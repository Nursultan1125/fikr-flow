from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('documents', '0001_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='projectdocument',
            name='summary',
            field=models.TextField(
                blank=True,
                help_text='LangChain map_reduce summary — used instead of full text to save tokens',
            ),
        ),
    ]
