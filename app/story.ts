export const starter = { id: 'cluj', title: 'O dimineață în Cluj', kind: 'Short story', created: 0 }
export const paragraphs = [
  [
    'E o dimineață liniștită de primăvară în Cluj. Soarele se ridică încet deasupra orașului, iar străzile încep să prindă viață.',
    'It’s a quiet spring morning in Cluj. The sun rises slowly above the city, and the streets begin to come to life.',
  ],
  [
    'Deschid fereastra și respir aerul proaspăt. De la brutăria din colț vine un miros de pâine caldă. Îmi iau geanta și cobor în stradă.',
    'I open the window and breathe in the fresh air. A smell of warm bread comes from the bakery on the corner. I grab my bag and go down to the street.',
  ],
  [
    'În drum spre piață, trec pe lângă o cafenea mică. La o masă de lângă ușă, o pisică neagră doarme pe un scaun. Pe spătarul lui scrie ceva cu litere aurii.',
    'On my way to the square, I pass a small café. At a table by the door, a black cat is sleeping on a chair. Something is written on its backrest in gold letters.',
  ],
  [
    'Mă apropii și citesc cu voce tare. „Locul lui Matei.” Pisica deschide un ochi verde, se uită la mine și adoarme la loc.',
    'I come closer and read aloud. “Matei’s seat.” The cat opens one green eye, looks at me and falls back asleep.',
  ],
  [
    '— Vrei o cafea? mă întreabă o fată cu un șorț albastru. Îi spun că da și arăt spre scaunul de lângă Matei.',
    '“Would you like a coffee?” asks a girl in a blue apron. I say yes and point to the chair next to Matei.',
  ],
  [
    '— Aici pot să stau? Fata zâmbește. „Sigur, dar ai grijă! Dacă te ridici, pierzi locul.”',
    '“Can I sit here?” The girl smiles. “Of course, but be careful! If you get up, you lose your seat.”',
  ],
  [
    'Îmi beau cafeaua încet și privesc oamenii care trec prin piață. Un băiat aleargă după tramvai. Două femei aleg flori pentru o prietenă.',
    'I slowly drink my coffee and watch the people passing through the square. A boy runs after the tram. Two women are choosing flowers for a friend.',
  ],
  [
    'Când mă ridic să plătesc, Matei sare pe scaunul meu. Acum înțeleg de ce scaunul lui este singurul fără pernă.',
    'When I get up to pay, Matei jumps onto my chair. Now I understand why his chair is the only one without a cushion.',
  ],
]
export const story = paragraphs.map((p) => p[0]).join('\n\n')
export function canonicalText(s: string) {
  return s
    .normalize('NFC')
    .toLocaleLowerCase('ro')
    .replaceAll('ş', 'ș')
    .replaceAll('ţ', 'ț')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/gu, ' ')
    .trim()
}
export function normalize(s: string) {
  return canonicalText(s).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
}
export const sentences = (s: string) =>
  s
    .match(/[^.!?…]+(?:[.!?…]+[”»"’]*)?/gu)
    ?.map((x) => x.trim())
    .filter(Boolean) || []
const dict: Record<string, string> = {}
const vocab = `e=is|o=a|dimineață=morning|liniștită=quiet, peaceful|de=of, from|primăvară=spring|în=in|cluj=Cluj|soarele=the sun|se=itself|ridică=rises, lifts|încet=slowly, softly|deasupra=above|orașului=of the city|iar=and, while|străzile=the streets|încep=begin|să=to|prindă=catch, take on|viață=life
deschid=I open|fereastra=the window|și=and|respir=I breathe|aerul=the air|proaspăt=fresh|la=at, to|brutăria=the bakery|din=from, in|colț=corner|vine=comes|un=a, one|miros=smell, scent|pâine=bread|caldă=warm|îmi=to me, my|iau=I take|geanta=the bag|cobor=I go down|stradă=street
drum=road, way|spre=towards|piață=square, market|trec=I pass, they pass|pe=on|lângă=near, beside|cafenea=café|mică=small|masă=table, meal|ușă=door|pisică=cat|neagră=black|doarme=sleeps|scaun=chair|spătarul=the backrest|lui=his, of|scrie=writes, says|ceva=something|cu=with|litere=letters|aurii=golden
mă=me, myself|apropii=approach, bring closer|citesc=I read|voce=voice|tare=loud, strong|locul=the place, the seat|matei=Matei|pisica=the cat|deschide=opens|ochi=eye|verde=green|uită=looks, forgets|mine=me|adoarme=falls asleep|loc=place
vrei=you want|cafea=coffee|întreabă=asks|fată=girl|șorț=apron|albastru=blue|îi=to her, to him|spun=I say|că=that|da=yes|arăt=I show, I point|scaunul=the chair
aici=here|pot=I can|stau=I sit, I stay|fata=the girl|zâmbește=smiles|sigur=of course, sure|dar=but|ai=you have|grijă=care|dacă=if|te=you, yourself|ridici=you get up|pierzi=you lose
beau=I drink|cafeaua=the coffee|privesc=I watch|oamenii=the people|care=who, which|prin=through|băiat=boy|aleargă=runs|după=after|tramvai=tram|două=two|femei=women|aleg=they choose|flori=flowers|pentru=for|prietenă=friend
când=when|ridic=I get up, I lift|plătesc=I pay|sare=jumps, salt|meu=my, mine|acum=now|înțeleg=I understand|ce=what|este=is|singurul=the only one|fără=without|pernă=cushion, pillow
bună=hello, good|bună ziua=hello, good day|bună dimineața=good morning|bună seara=good evening|noapte bună=good night|mulțumesc=thank you|cu plăcere=you’re welcome|ce faci=how are you|salut=hi|casă=house, home|acasă=at home|carte=book|cartea=the book|cărți=books|cărțile=the books|azi=today|astăzi=today|mâine=tomorrow|ieri=yesterday|apă=water|apă rece=cold water|vreau=I want|merg=I go|îmi dau seama=I realise|are=has|ana are mere=Ana has apples|mere=apples|nu=no, not|sunt=I am, they are|bine=well, fine|frumos=beautiful|frumoasă=beautiful|zi=day|ziua=the day|românia=Romania|limba română=the Romanian language|la revedere=goodbye|te rog=please|bună dimineață=good morning|magazin=shop|învăț=I learn|română=Romanian
o dimineață=a morning|o dimineață liniștită=a quiet morning|dimineață liniștită=quiet morning|de primăvară=spring, of spring|liniștită de primăvară=peaceful spring|o dimineață în cluj=a morning in Cluj|în cluj=in Cluj|se ridică=rises|soarele se ridică=the sun rises|deasupra orașului=above the city|să prindă viață=to come to life|prindă viață=come to life|încep să prindă viață=begin to come to life|deschid fereastra=I open the window|aerul proaspăt=the fresh air|de la=from|din colț=on the corner|pâine caldă=warm bread|îmi iau=I take|îmi iau geanta=I grab my bag|în drum spre=on the way to|în drum spre piață=on the way to the square|pe lângă=past, beside|o cafenea mică=a small café|o pisică neagră=a black cat|pisică neagră=black cat|mă apropii=I come closer|cu voce tare=out loud|se uită=looks|la loc=back, in place|ai grijă=be careful|de ce=why`
for (const item of vocab.split(/[|\n]/)) {
  const [k, v] = item.split('=')
  dict[k] = v
}
for (const [ro, en] of paragraphs) {
  const a = sentences(ro),
    b = sentences(en)
  if (a.length === b.length) a.forEach((s, i) => (dict[normalize(s)] = b[i]))
  dict[normalize(ro)] = en
}
export function gloss(s: string) {
  const k = normalize(s)
  return Object.hasOwn(dict, k) ? dict[k] : ''
}

// A copy of the bundled single-word entries keeps download time independent
// of book length, even for multi-million-character texts.
export function offlineGlossary(): Record<string, string> {
  const local: Record<string, string> = {}
  for (const [k, v] of Object.entries(dict)) if (!k.includes(' ')) local['local:' + k] = v
  return local
}
