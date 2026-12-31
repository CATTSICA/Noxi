"""Rebuild Lumi's lookup files with python scripts/word-forms.py path/to/kaikki.org-dictionary-Romanian.jsonl."""
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

output = Path(__file__).resolve().parents[1] / 'public/forms'
groups = defaultdict(set)
totals = Counter()

def clean(word):
    return word.lower().replace('ş', 'ș').replace('ţ', 'ț')

def add(kind, forms, aliases):
    if not all(form.isalpha() for form in forms):
        return
    row = (kind, *forms)
    groups[row].update(key for key in aliases if key.isalpha())

for line in open(sys.argv[1], encoding='utf8'):
    entry = json.loads(line)
    pos = entry['pos']
    if pos not in ('adj', 'verb', 'noun') or not entry.get('forms'):
        continue
    word = clean(entry['word'])
    table = [(clean(f['form']), set(f.get('tags', []))) for f in entry['forms']
             if f.get('source') and f['form'].isalpha()]
    if not table:
        continue
    def first(*tags):
        return next((f for f, t in table if t.issuperset(tags)), '')
    aliases = [f for f,t in table if 'vocative' not in t]
    if pos == 'adj':
        # The first indefinite forms are nominative/accusative.
        forms = [first('indefinite', g, n) for n in ('singular', 'plural')
                 for g in ('masculine', 'feminine')]
        if forms[0] == word:
            add('adj', forms, aliases)
    elif pos == 'noun':
        gender = next((tag[0] for tag in entry['senses'][0].get('tags', [])
                       if tag in ('masculine','feminine','neuter')), 'noun')
        add(gender, [word, first('nominative', 'indefinite', 'plural')], aliases)
    else:
        forms = [first('present', 'indicative', person+'-person', n)
                 for n in ('singular', 'plural') for person in ('first','second','third')]
        add('verb', [word, *forms], [f for f,t in table if 'indicative' in t or 'participle' in t])

# Common possessives and demonstratives outside the adjective tables.
for forms in ('meu mea mei mele', 'tău ta tăi tale', 'său sa săi sale',
              'nostru noastră noștri noastre', 'vostru voastră voștri voastre',
              'acest această acești aceste', 'acel acea acei acele',
              'acesta aceasta aceștia acestea', 'acela aceea aceia acelea'):
    add('det', forms.split(), [])

# Shard by initial so looking up one word does not load the entire dictionary.
shards = defaultdict(list)
for row, aliases in sorted(groups.items()):
    keys = aliases.union(row[1:])
    totals[row[0]] += 1
    for initial in sorted(set(k[0] for k in keys)):
        if initial in 'abcdefghijklmnopqrstuvwxyzăâîșț':
            shards[ord(initial)].append([*row, *sorted(k for k in aliases.difference(row[1:]) if k.startswith(initial))])
for code, rows in shards.items():
    (output / f'{code}.json').write_text('[\n' + ',\n'.join(json.dumps(row,ensure_ascii=False,separators=(',',':')) for row in rows) + '\n]\n',encoding='utf8')
print(totals)
