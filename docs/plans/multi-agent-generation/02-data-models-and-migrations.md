# 02 — Модели данных и миграции

**Цель:** добавить `TaskGenerationJob`, превратить `SubTask` в дерево, добавить поля для экспортируемого промта.
**Зависит от:** `00`. **Нужен для:** `04`, `06`, `08`.

## 2.1 `TaskGenerationJob` — в `backend/apps/ai_analysis/models.py`

Почему в `ai_analysis`, а не в `tasks`: джоб — артефакт AI-оркестрации (как `ProjectAnalysis`), и Celery-таски
генерации живут в `ai_analysis/` и импортируют `tasks.models`, не наоборот → избегаем циклической зависимости.

```python
class TaskGenerationJob(models.Model):
    class Status(models.TextChoices):
        QUEUED = 'queued'
        PLANNING = 'planning'
        GENERATING = 'generating'
        FINALIZING = 'finalizing'
        COMPLETED = 'completed'
        COMPLETED_WITH_WARNINGS = 'completed_with_warnings'
        FAILED = 'failed'
        CANCELLED = 'cancelled'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    project = models.ForeignKey('projects.Project', on_delete=models.CASCADE, related_name='generation_jobs')
    analysis = models.ForeignKey('ai_analysis.ProjectAnalysis', on_delete=models.SET_NULL,
                                 null=True, blank=True, related_name='generation_jobs')
    status = models.CharField(max_length=30, choices=Status.choices, default=Status.QUEUED)
    depth = models.PositiveSmallIntegerField(default=3,
              validators=[MinValueValidator(3), MaxValueValidator(10)])
    current_phase = models.CharField(max_length=120, blank=True)   # подпись для прогресс-бара

    total_nodes = models.PositiveIntegerField(default=0)           # ОЦЕНКА, сверяется в finalize
    completed_nodes = models.PositiveIntegerField(default=0)       # инкремент только через F()
    failed_nodes = models.PositiveIntegerField(default=0)

    plan = models.JSONField(default=dict, blank=True)              # вывод оркестратора (эпики/структура)
    critical_points = models.JSONField(default=list, blank=True)   # критические моменты/риски

    orchestrator_tier = models.CharField(max_length=40, blank=True)
    worker_tier = models.CharField(max_length=40, blank=True)
    orchestrator_model = models.CharField(max_length=120, blank=True)  # фактически использованная
    worker_model = models.CharField(max_length=120, blank=True)
    error_message = models.TextField(blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'task_generation_jobs'
        ordering = ['-created_at']

    @property
    def progress_percent(self) -> int:
        if not self.total_nodes:
            return 0
        pct = round(self.completed_nodes / self.total_nodes * 100)
        # не показываем 100%, пока не COMPLETED
        if self.status not in (self.Status.COMPLETED, self.Status.COMPLETED_WITH_WARNINGS):
            return min(pct, 99)
        return min(pct, 100)
```

> `progress_percent` — **@property, не поле**: третий хранимый счётчик мог бы рассинхронизироваться с двумя другими.

## 2.2 Дерево глубины 3–10 — self-FK на `SubTask` (`backend/apps/tasks/models.py`)

Вариант A (выбран). Сохраняет Kanban-доску (Epic=L1, Task=L2) и существующие rollup'ы оценки; рекурсия нужна
только на одном self-референсном уровне.

Добавить в `SubTask`:
```python
parent = models.ForeignKey('self', null=True, blank=True, on_delete=models.CASCADE, related_name='children')
depth = models.PositiveSmallIntegerField(default=3)   # 3 = прямой ребёнок Task; глубже инкремент
complexity_score = models.IntegerField(default=1)
is_leaf = models.BooleanField(default=False)
agent_prompt = models.TextField(blank=True)           # экспортируемый промт для листа-SubTask
# (description, estimated_hours, order, status, assigned_to уже есть)

class Meta:
    ordering = ['order', 'created_at']
    indexes = [models.Index(fields=['parent'])]       # обход дерева
```

**Отклонённые альтернативы:**
- *Generic `TaskNode` (MPTT/closure-table)* — чистая произвольная глубина, но ломает Epic/Task/SubTask, все
  сериализаторы, board, `cost-summary`, `build_full_context`. Слишком большой blast-radius.
- *Жёсткие 3 уровня* — не выполняет требование глубины 3–10.

## 2.3 Экспортируемый промт на уровне `Task` (`backend/apps/tasks/models.py`)

Не репокаем `technical_description` (его читают `chat_with_project` и `build_full_context`). Добавляем отдельные:
```python
agent_prompt = models.TextField(blank=True)
agent_prompt_status = models.CharField(max_length=20, default='idle',
    choices=[('idle','idle'),('processing','processing'),('completed','completed'),('failed','failed')])
```
Логика: для листьев на уровне Task (если воркер остановил дробление на L2) промт пишется в `Task.agent_prompt`;
для листьев глубже — в `SubTask.agent_prompt`.

## 2.4 Миграции

Все новые поля nullable / с дефолтами → аддитивные миграции **без backfill**. Команды **из корня репо**:
```
python manage.py makemigrations tasks          # → 0005_subtask_tree_and_agent_prompt
python manage.py makemigrations ai_analysis     # → 0004_taskgenerationjob
python manage.py migrate
```
Текущее состояние истории: `tasks` на `0004_task_technical_description`, `ai_analysis` на
`0003_projectanalysis_executive_summary` — новые номера 0005 / 0004 соответственно.

## Критерии готовности

- [ ] `TaskGenerationJob` создан; `progress_percent` — property с клампом ≤99 до завершения.
- [ ] `SubTask` имеет `parent`/`depth`/`complexity_score`/`is_leaf`/`agent_prompt` + индекс на `parent`.
- [ ] `Task` имеет `agent_prompt`/`agent_prompt_status`.
- [ ] Миграции сгенерированы из корня; `python manage.py makemigrations --check --dry-run` чист;
      `python manage.py check` без ошибок.

## Подводные камни

- `on_delete=CASCADE` на `SubTask.parent` → удаление узла каскадит поддерево. Это желаемо, но помни при чистках.
- Импорты валидаторов: `from django.core.validators import MinValueValidator, MaxValueValidator`.
- `Project` и `ProjectAnalysis` ссылать строками (`'projects.Project'`) — избежать циклических импортов.
- Не забудь `import uuid` в `models.py` (если ещё не импортирован).
