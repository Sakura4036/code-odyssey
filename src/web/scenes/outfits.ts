export type Outfit = readonly [
  hat: 'knit' | 'cap' | 'beret' | 'brim' | 'band' | 'crown' | 'helm' | 'witch',
  scarf: string,
  trim: string,
  pin: 'leaf' | 'star' | 'gem' | 'wing' | 'cross',
  glasses?: boolean
]

const outfits: Record<string, Outfit> = {
  voyager: ['knit', '#ee5847', '#ffab66', 'star'],
  gardener: ['brim', '#269f76', '#ffda72', 'leaf'],
  'night-watch': ['witch', '#6150ba', '#a3e9ff', 'star'],
  ranger: ['beret', '#308764', '#c5ef7e', 'wing'],
  gatekeeper: ['helm', '#72669d', '#f2cc88', 'gem', true],
  messenger: ['cap', '#ba415a', '#ffc975', 'wing'],
  annotator: ['beret', '#e17446', '#fff694', 'star', true],
  captain: ['cap', '#294488', '#fff0c4', 'star'],
  archivist: ['brim', '#8d4263', '#eec588', 'gem', true],
  builder: ['helm', '#e78922', '#ffe65f', 'star'],
  healer: ['cap', '#d75469', '#ffede0', 'cross'],
  refiner: ['beret', '#6860ce', '#8af4db', 'gem'],
  tester: ['helm', '#168a9b', '#ffea97', 'cross', true],
  sunrise: ['knit', '#eb8036', '#fff0a5', 'wing'],
  weekend: ['brim', '#338fc0', '#76ffe1', 'wing'],
  marathon: ['band', '#de4c3c', '#ffdd76', 'cross'],
  scholar: ['witch', '#653571', '#fda7b6', 'leaf', true],
  sprinter: ['band', '#3473cf', '#c1fffe', 'wing'],
  navigator: ['cap', '#198792', '#91ffac', 'gem', true],
  polyglot: ['knit', '#cb57a5', '#a0faff', 'leaf', true],
  'month-streak': ['knit', '#269b86', '#ffeca2', 'gem'],
  'secret-night-atlas': ['witch', '#4c48ad', '#ffdf72', 'gem', true],
  'secret-dial': ['crown', '#b35632', '#fff498', 'star'],
  'secret-constellation': ['crown', '#514bbb', '#8dfbff', 'wing'],
  'secret-reader': ['beret', '#27779c', '#ffeda5', 'wing', true],
  'secret-relay': ['brim', '#b93877', '#73ffe3', 'star'],
  'secret-keeper': ['crown', '#208765', '#d4ff85', 'leaf', true],
  'secret-craft': ['crown', '#ad3c92', '#ffd773', 'gem', true],
}

export function wardrobe(id: string) {
  const selected = Object.hasOwn(outfits, id) ? outfits[id] : outfits.voyager
  return [
    selected,
    ...[outfits.voyager, outfits.gardener, outfits.gatekeeper]
      .filter((item) => item[0] !== selected[0])
      .slice(0, 2),
  ]
}
