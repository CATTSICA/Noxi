"""Rebuild Noxi's lookup files with python scripts/word-forms.py path/to/kaikki.org-dictionary-Romanian.jsonl."""
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

output = Path(__file__).resolve().parents[1] / 'public/forms'
groups = {}
alphabet = 'abcdefghijklmnopqrstuvwxyzăâîșț'


def clean(word):
    return word.lower().replace('ş', 'ș').replace('ţ', 'ț')


def add(kind, forms, aliases, hint='', verb=None):
    if not forms[0] or not all(c in alphabet for c in forms[0]):
        return
    key = (kind, *forms)
    if key not in groups:
        groups[key] = {'kind': kind, 'forms': forms, 'aliases': set()}
        if hint:
            groups[key]['hint'] = hint
        if verb:
            groups[key]['verb'] = verb
    groups[key]['aliases'].update(k for k in aliases if k.isalpha())


def first(table, *tags):
    return next((f for f, t in table if t.issuperset(tags)), '')


def verb_entry(word, entry, hint):
    # Secondary auxiliary tables for avea and vrea are not indicative forms
    # of the lexical verb. Keep them out of the displayed paradigms.
    table = []
    for f in entry['forms']:
        if f.get('source') != 'conjugation':
            continue
        if f['form'].startswith('ro-conj-aux'):
            break
        value = clean(f['form']).removeprefix('să ')
        if value.isalpha():
            table.append((value, set(f.get('tags', []))))

    def persons(*tags):
        return [first(table, *tags, p + '-person', n)
                for n in ('singular', 'plural') for p in ('first', 'second', 'third')]

    present = persons('present', 'indicative')
    if not any(present):
        return
    details = {
        'imperfect': persons('imperfect', 'indicative'),
        'simple': persons('perfect', 'indicative'),
        'pluperfect': persons('pluperfect', 'indicative'),
        'subjunctive': persons('present', 'subjunctive'),
        'participle': first(table, 'participle', 'past'),
        'imperative': [first(table, 'imperative', n) for n in ('singular', 'plural')],
    }
    if {'alt-of', 'obsolete'}.intersection(entry['senses'][0].get('tags', [])):
        details['variant'] = True
    aliases = [f for f, tags in table if tags.intersection(
        {'indicative', 'subjunctive', 'imperative', 'gerund', 'participle'})]
    if word == 'avea':
        aliases += ['a', 'ați']
    if word == 'vrea':
        aliases += ['voi', 'vei', 'va', 'vom', 'veți']
    add('verb', [word, *present], aliases, hint, details)


with open(sys.argv[1], encoding='utf8') as source:
    for line in source:
        entry = json.loads(line)
        pos = entry['pos']
        if pos not in ('adj', 'verb', 'noun'):
            continue
        sense = entry['senses'][0]
        tags = set(sense.get('tags', []))
        if 'form-of' in tags:
            continue
        word = clean(entry['word'])
        gloss = next(iter(sense.get('glosses', [])), '')
        hint = gloss.split(' (')[0].split(';')[0].split(',')[0].strip()
        if len(hint) > 40:
            hint = ''
        if pos == 'verb':
            if entry.get('forms'):
                verb_entry(word, entry, hint)
            continue
        table = [(clean(f['form']), set(f.get('tags', []))) for f in entry.get('forms', [])
                 if f.get('source') and f['form'].isalpha()]
        aliases = [f for f, t in table if 'vocative' not in t]
        if pos == 'adj':
            forms = [first(table, 'indefinite', g, n) for n in ('singular', 'plural')
                     for g in ('masculine', 'feminine')]
            if forms[0] == word and all(forms):
                add('adj', forms, aliases, hint)
        else:
            gender = next((g[0] for g in ('masculine', 'feminine', 'neuter') if g in tags), 'noun')
            plural = first(table, 'nominative', 'indefinite', 'plural')
            if not plural:
                plural = next((clean(f['form']) for f in entry.get('forms', [])
                               if f.get('tags') == ['plural'] and f['form'].isalpha()), '')
            # A mass noun still has a gender even if it has no plural.
            if len(word) > 1 and (gender != 'noun' or plural):
                # Some uncountable noun tables expose bare case endings like 'ei'.
                aliases = [a for a in aliases if len(a) >= max(2, len(word) - 2)]
                add(gender, [word, plural], aliases, hint)

for forms in ('meu mea mei mele', 'tău ta tăi tale', 'său sa săi sale',
              'nostru noastră noștri noastre', 'vostru voastră voștri voastre',
              'acest această acești aceste', 'acel acea acei acele',
              'acesta aceasta aceștia acestea', 'acela aceea aceia acelea'):
    add('det', forms.split(), [])

# Only retain glosses for ambiguous lookups. Split by initial so looking up
# one word loads a fraction of the dictionary, including irregular forms.
def keys(row):
    return row['aliases'].union(row['forms']) - {''}


frequency = Counter(k for row in groups.values() for k in keys(row))
shards = defaultdict(list)
for _, row in sorted(groups.items()):
    if not any(frequency[k] > 1 for k in keys(row)):
        row.pop('hint', None)
    for initial in sorted(set(k[0] for k in keys(row))):
        if initial in alphabet:
            aliases = sorted(k for k in row['aliases'].difference(row['forms']) if k.startswith(initial))
            shards[ord(initial)].append({**row, 'aliases': aliases})
for code, rows in shards.items():
    data = ',\n'.join(json.dumps(row, ensure_ascii=False, separators=(',', ':')) for row in rows)
    (output / f'{code}.json').write_text('[\n' + data + '\n]\n', encoding='utf8')
print(Counter(row['kind'] for row in groups.values()))
