// Look for evidence on the appropriate side of the selected occurrence.
// The nearest cue in this clause counts more than another use of the same word.
type Sense = {
  en: string
  before?: RegExp
  after?: RegExp
  nearby?: RegExp
}
const senses = new Map<string, Sense[]>()
function define(forms: string, ...readings: Sense[]) {
  for (const word of forms.split(' ')) senses.set(word, readings)
}

define('sare',
  {
    en: 'jumps',
    after: /^(pe|peste|din|în|de|la|spre|jos|sus|afară|coarda|gardul|zidul|obstacolul)$/,
    before: /^(el|ea|cine|copilul|pisica|câinele|iepurele|matei)$/,
  },
  {
    en: 'salt',
    before: /^(de|cu|fără|niște|puțină|multă|pui|pun|pune|pus|adaug|adaugă|adăugat|prea|destulă|mai|cumpăr)$/,
    nearby: /^(sup[ăa]|ciorb[ăa]|piper|zahăr|gust|mâncare|bucătărie|linguriță|bucate)$/,
  },
)
define('vin',
  {
    en: 'wine',
    before: /^(un|de|cu|fără|niște|puțin|bea|beau|bem|bei|băut|torn|servim|cumpăr|cumpărat|adus|vreau)$/,
    after: /^(alb|roșu|rosé|sec|dulce|fiert|spumant|bun|vechi|demisec)$/,
    nearby: /^(pahar|paharul|pahare|sticlă|sticla|litru|struguri|cramă|bere|alcool)$/,
  },
  {
    en: 'they come',
    before: /^(ei|ele|copiii|oamenii|oaspeții|prietenii|părinții|trenurile)$/,
    after: /^(ei|ele|copiii|oaspeții|prietenii|părinții)$/,
  },
  {
    en: 'I’m coming',
    after: /^(acasă|imediat|acum|mâine|azi|diseară|repede|îndată|aici|acolo|la|spre|din|cu|să|după|și|în|pe|de|mai|curând)$/,
    before: /^(eu|să|când|acum|mâine|azi|nu|mai|pot|oare)$/,
  },
)
define('mare',
  {
    en: 'sea',
    before: /^(la|dinspre|din|spre|pe|lângă|către|peste)$/,
    nearby: /^(plaj[ăa]|valurile|valuri|nisip|litoral|malul|țărmul|înotăm|înot|navigăm|vaporul)$/,
  },
  {
    en: 'big',
    before: /^(foarte|prea|mai|atât|destul|așa|cel|cea|un|o|e|este|era|cas[ăa]|câine(le)?|copac(ul)?|oraș(ul)?|mas[ăa]|familie|familia|problem[ăa]|grădin[ăa]|bucurie|mașin[ăa]|carte|val(ul)?|vapor(ul)?|ochi|om(ul)?|băiat(ul)?|bloc(ul)?|apartament(ul)?)$/,
    after: /^(decât|problemă|bucurie|oraș|greșeală|succes|plăcere)$/,
    nearby: /^(mic|mică|imens|uriaș|înalt)$/,
  },
)
define('marea',
  {
    en: 'the sea',
    after: /^(neagră|mediterană|adriatică|e|este|albastră|liniștită|agitată|calmă)$/,
    nearby: /^(plajă|valuri|țărm|albastră|navigăm|văd|privesc)$/,
  },
  { en: 'great', after: /^(majoritate|problemă|bucurie|surpriză|britanie|unire|provocare)$/ },
)
define('bancă banca bănci băncile băncii',
  {
    en: 'bench',
    after: /^(sub|lângă|liberă|verde|goală|ruptă|veche)$/,
    before: /^pe$/,
    nearby: /^(parc|parcul|parcului|grădină|lemn|șezut|așez|așază|așezat|așezăm|șed|odihnesc|copac|stație|bancuță|așează)$/,
  },
  {
    en: 'bank',
    nearby: /^(ban[iu].*|cont.*|card.*|credit.*|împrumut.*|depozit.*|dobân.*|transfer.*|economii|euro|lei|depun.*|depus|retrag.*|retras|plată|plătesc|financiar.*|națională|comercială|schimb|salariul)$/,
  },
  {
    en: 'school desk',
    nearby: /^(școală|clasă|clasei|coleg.*|elev.*|profesor.*|tablă|lecții)$/,
  },
)
define('masă masa mese mesele mesei',
  {
    en: 'table',
    before: /^(pe|sub|lângă|șterg|șterge|mut|mută|ridic|așez|pun)$/,
    after: /^(lângă|rotundă|pătrată|dreptunghiulară|mare|mică|liberă)$/,
    nearby: /^(scaun.*|lemn|mobilă|picioare|raft|vază|rezerv.*|bucătărie|colțul|lângă|așezat|așază)$/,
  },
  {
    en: 'meal',
    before: /^(luăm|iau|ia|iei|luați|luat|lua|servim|servesc|servește|servit|gătesc|pregătesc|pregătit|după|pentru)$/,
    after: /^(delicioasă|gustoasă|copioasă|caldă|sănătoasă|hrănitoare)$/,
    nearby: /^(delicio.*|gustoa.*|copio.*|mănânc.*|mâncăm|mâncat|mâncare|prânz.*|cină|foame|dejun|poftă|gătit|servi.*|sățioasă)$/,
  },
  {
    en: 'mass',
    after: /^(corporală|atomică|moleculară|totală|critică|corpului|obiectului)$/,
    nearby: /^(kilogram.*|gram.*|kg|fizică|inerție|volum|densitate|particul.*|greutate|energie)$/,
  },
)
define('lac lacul lacului',
  {
    en: 'lake',
    before: /^(în|din|pe|lângă|spre|peste|către)$/,
    nearby: /^(apă|apa|mal.*|înot.*|pesc.*|pești|barc.*|munte|rațe|adânc.*|natur.*)$/,
  },
  {
    en: 'varnish',
    nearby: /^(lemn.*|mobilă|parchet.*|straturi|vopsea|pensulă|ușă|aplic.*|dau)$/,
  },
  { en: 'nail polish', nearby: /^(unghii.*|manichiur.*)$/ },
)
define('broască broasca broaște',
  {
    en: 'lock',
    nearby: /^(chei.*|uș.*|încuiet.*|poartă|descui.*|încui.*|stricat.*|lăcătuș.*)$/,
  },
  { en: 'frog', nearby: /^(apă|lac.*|baltă|sare|orăcăie|verde|iaz.*|animal.*|prins|nuferi)$/ },
)
define('poartă',
  {
    en: 'gate',
    before: /^(o|la|pe|prin|din|spre|lângă|de|în|închide|deschide)$/,
    nearby: /^(curții|gard.*|intrare|fier|curte|fotbal|gol)$/,
  },
  {
    en: 'wears',
    after: /^(un|o|roch.*|pantaloni|ochelari.*|cămaș.*|pălărie|hain.*|haine|tricou.*|pantofi|costum.*|geacă|blugi)$/,
    nearby: /^(roch.*|ochelari.*|haine|pantofi|cămaș.*|uniform.*)$/,
  },
  { en: 'carries', after: /^(numele|răspunderea|vina|bagaj.*|geanta|ghiozdan.*)$/ },
)
define('cer',
  {
    en: 'sky',
    before: /^(pe|din|spre|către|la|în|sub|de|un)$/,
    nearby: /^(stele.*|nori.*|albastru|soare.*|lună|avion.*|senin|păsări)$/,
  },
  {
    en: 'ask for',
    before: /^(eu|ei|ele|îți|îi|vă|le|să)$/,
    after: /^(ajutor.*|scuze|voie|bani|iertare|un|o|să|mai|informații)$/,
  },
)
define('copii',
  {
    en: 'copies',
    before: /^(două|câteva|aceste|multe)$/,
    after: /^(ale|după|xerox|identice|color|legalizate|digitale)$/,
    nearby: /^(document.*|acte.*|dosar.*|imprimant.*|xerox|fotocop.*|original.*|pașaport.*|buletin.*|tipăr.*|print.*|fișier.*|diplom.*)$/,
  },
  {
    en: 'children',
    before: /^(doi|acești|niște|mulți|pentru)$/,
    after: /^(mici|frumoși|se|joacă|aleargă|învață|fericiți)$/,
    nearby: /^(părin.*|joacă|jucăr.*|școal.*|clasă|grădiniță|parc|familie|băieți|fete|ani|mamă)$/,
  },
)
define('măr mărul',
  {
    en: 'apple',
    before: /^(mănânc|mănâncă|mâncat|iau|vrei|gust|tai|cumpăr)$/,
    after: /^(roșu|verde|dulce|copt|acru|proaspăt)$/,
    nearby: /^(fruct.*|plăcint.*|suc.*|coș.*|mușcat|decoji.*|mănânc.*|mâncat|gust.*|cumpăr.*|tai|tăiat)$/,
  },
  {
    en: 'apple tree',
    before: /^(sub|plantat|plantez|sadit|sădit|urc)$/,
    nearby: /^(livad.*|înflor.*|creng.*|pom.*|plant.*|grădină|copac.*|flori.*|frunze.*|ramuri.*)$/,
  },
)
define('păr părul',
  {
    en: 'hair',
    nearby: /^(blond.*|lung|scurt|negru|brunet.*|creț|piept.*|șampon.*|vops.*|tund.*|spăl.*|cap.*|frizer.*|fir.*)$/,
  },
  {
    en: 'pear tree',
    before: /^(sub|plantat|plantez)$/,
    nearby: /^(livad.*|pere|pom.*|copac.*|plant.*|grădin.*|înflor.*|ramuri.*|fruct.*)$/,
  },
)
define('minte',
  {
    en: 'mind',
    before: /^(în|din|de|la|țin|ține|ținut|ții|ținem|țineți|o|prin)$/,
    nearby: /^(gând.*|memorie|limpede|aminte)$/,
  },
  {
    en: 'lies',
    before: /^(el|ea|cine|mă|te|ne|o|îl|nu|iar|mereu)$/,
    after: /^(mereu|des|iar|din|tot|când|despre|că)$/,
    nearby: /^(adevăr.*|minciun.*|crede.*)$/,
  },
)
define('port',
  {
    en: 'harbour',
    before: /^(la|în|spre|din|către|un|lângă)$/,
    nearby: /^(vapor.*|nav.*|barc.*|mare|doc.*|maritim.*)$/,
  },
  {
    en: 'I wear',
    before: /^eu$/,
    after: /^(o|un|ochelari.*|roch.*|pantof.*|pantaloni.*|haine|cămaș.*|tricou.*|blugi|geacă)$/,
  },
  { en: 'port', nearby: /^(usb|tcp|ethernet|calculator.*|cablu.*|laptop.*)$/ },
)
define('leu lei leul',
  {
    en: 'lion',
    nearby: /^(zoo|zoologică|animal.*|rege.*|jungl.*|coamă|sav.*|răge.*|cușcă|pui.*|vânătoare|pradă)$/,
  },
  {
    en: 'leu (Romanian currency)',
    before: /^\d+(?:[.,]\d+)?$/,
    nearby: /^(cost.*|preț.*|plăt.*|bani.*|moned.*|cumpăr.*|euro|dolar.*|schimb.*|rest.*|salari.*)$/,
  },
)
define('noi',
  {
    en: 'we',
    after: /^(suntem|avem|facem|purtăm|mâncăm|citim|plecăm|venim|locuim|învățăm|lucrăm|scriem|vorbim|cumpărăm|am|vom|mergem|ne|vrem|știm|doi|două|toți|putem|înșine|o)$/,
    before: /^(și|doar|numai)$/,
  },
  { en: 'us', before: /^(la|pentru|cu|de|pe|despre|lângă|dintre|în|spre|între|fără)$/ },
  {
    en: 'new',
    before: /^(mai|haine|pantofi|cărți|mașini|lucruri|case|blocuri|idei|clădiri|cele|cei|sunt|foarte|prieteni|cuvinte|pantaloni|școli|colegi|jucării)$/,
    after: /^(idei|cărți|lucruri|cuvinte|colegi|prieteni|oportunități|haine)$/,
  },
)
define('nouă',
  {
    en: 'nine',
    before: /^(ora|la|numărul|de|opt|șapte|sunt)$/,
    after: /^(ani|zile|ore|luni|lei|copii|minute|oameni|cărți|sute|mii|kilometri|dimineața|seara)$/,
  },
  {
    en: 'new',
    before: /^(o|cas[ăa]|carte|mașin[ăa]|rochie|școal[ăa]|bluz[ăa]|cea|foarte|e|este|geac[ăa]|idee|viață|mai|lume)$/,
    after: /^(casă|carte|mașină|zi|lume|idee|viață)$/,
  },
  { en: 'to us', after: /^(ne|ni)$/, before: /^(și|doar|spune)$/ },
)
define('mai',
  { en: 'May', before: /^(în|luna|\d{1,2})$/, after: /^(19|20)\d\d$/ },
  {
    en: 'more',
    after: /^(bun.*|mult.*|frumos.*|mare|mic.*|bine|puțin.*|repede|lent|înalt.*|ușor.*|scump.*|ieftin.*|devreme|târziu|greu|departe|aproape|clar.*|rău|nou.*|lung.*)$/,
  },
  { en: 'any longer', before: /^nu$/ },
)
define('somn somnul',
  { en: 'catfish', nearby: /^(pesc.*|peșt.*|râu.*|lac.*|undiț.*|prins|kg|kilogram.*)$/ },
  {
    en: 'sleep',
    nearby: /^(noapt.*|dorm.*|pat|obosit.*|odihn.*|vis.*|profund.*|ore|dulce|liniștit|bun|mi-e)$/,
  },
)
define('râs râsul',
  {
    en: 'lynx',
    nearby: /^(animal.*|pădur.*|mun.*|felin.*|vânătoare|sălbatic.*|carpați|blană)$/,
  },
  {
    en: 'laughter',
    before: /^(în|de|un)$/,
    nearby: /^(glum.*|banc.*|amuzant.*|vesel.*|izbucn.*)$/,
  },
  { en: 'laughed', before: /^(am|ai|a|ați|au)$/ },
)
define('pană pana',
  { en: 'power cut', nearby: /^(curent|electricitate|energie|lumină)$/ },
  { en: 'flat tyre', nearby: /^(mașin.*|biciclet.*|anvelop.*|roată|cauciuc.*|drum)$/ },
  { en: 'feather', nearby: /^(pasăre|păsări|arip.*|găină|păun|scris)$/ },
)
define('vie',
  {
    en: 'vineyard',
    before: /^(în|din|prin|la|de|o)$/,
    nearby: /^(strugur.*|vin|viț.*|cules.*|vii)$/,
  },
  {
    en: 'alive',
    before: /^(e|este|era|încă|rămâne)$/,
    nearby: /^(viaț.*|moartă|ființ.*|creatur.*)$/,
  },
)
define('cap capul',
  {
    en: 'head',
    nearby: /^(doare|durere.*|păr.*|ochi.*|lovit.*|pălărie.*|gât.*|pernă.*|dureri.*)$/,
  },
  { en: 'cape', nearby: /^(peninsul.*|geografic.*|coast.*|promontoriu|hartă)$/ },
)

const plural = new Map(Object.entries({
  bank: 'banks', bench: 'benches', 'school desk': 'school desks', table: 'tables',
  meal: 'meals', mass: 'masses', frog: 'frogs', lock: 'locks', lion: 'lions',
  'leu (Romanian currency)': 'lei (Romanian currency)',
}))
for (const form of ['bănci', 'băncile', 'mese', 'mesele', 'broaște', 'lei']) {
  const values = senses.get(form)!
  senses.set(form, values.map((s) => ({ ...s, en: plural.get(s.en) || s.en })))
}

export function readingsFor(key: string) {
  return senses.get(key) || []
}

// Resolve only when one sense has evidence. A nearby noun cannot outweigh
// the verb or preposition attached directly to the selected occurrence.
export function localSense(key: string, left: string[], right: string[]) {
  const options = readingsFor(key)
  if (!options.length) return
  let best = 0
  let result: string | undefined
  for (const sense of options) {
    const before = left.length && sense.before?.test(left[0])
    const after = right.length && sense.after?.test(right[0])
    let score = (before ? 12 : 0) + (after ? 10 : 0)
    if (sense.nearby) {
      for (let i = 0; i < Math.max(left.length, right.length); i++) {
        if (sense.nearby.test(left[i] || '') || sense.nearby.test(right[i] || '')) {
          score += 7 - i
          break
        }
      }
    }
    if (score > best) {
      best = score
      result = sense.en
    } else if (score === best) result = undefined
  }
  if (!best && (key === 'bancă' || key === 'banca') && left[0] === 'la') return 'bank'
  if (!best && key === 'bancă' && left[0] === 'o' && left[1] === 'pe') return 'bench'
  return result
}
