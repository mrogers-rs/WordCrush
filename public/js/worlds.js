// World (level group) definitions: theme, palette, twist, signature power and theme words.
export const WORLDS = [
  {
    id: 0, name: 'Sugarleaf Meadows', tag: 'Where every word begins',
    bg: ['#ffb3c7', '#ff7aa8', '#c2477d'], accent: '#ff4f8b', deco: 'flowers',
    twist: 'Learn the basics: clear the whole board by matching gems and spelling words with letter blocks.',
    power: { name: 'Blossom Burst', desc: 'Blasts a big flower-shaped cross around it.' },
    words: 'bloom bee honey petal rose tulip daisy lily seed leaf grass sun sweet candy sugar berry plum pear apple peach lemon lime fig melon garden field meadow nectar pollen sprout stem root bud tree nest bird lamb farm pie cake tart jam bunny fern hive',
  },
  {
    id: 1, name: 'Frostfall Peaks', tag: 'Thick ice and thin air',
    bg: ['#bfe9ff', '#6cb8f0', '#2f5fa8'], accent: '#3fa9f5', deco: 'snow',
    twist: 'Frozen tiles cannot be picked until you thaw them by clearing next to them. Words thaw everything around them!',
    power: { name: 'Blizzard', desc: 'Cracks a layer of ice everywhere and shatters 8 tiles.' },
    words: 'ice snow cold frost chill sled ski skate peak cliff rock glacier freeze frozen polar bear seal wind storm hail sleet flake white winter mitt coat scarf cocoa igloo yeti pine fir alps cave crisp',
  },
  {
    id: 2, name: 'Coral Lagoon', tag: 'Treasures sink, words rise',
    bg: ['#9ff3e2', '#2ec4c0', '#16658f'], accent: '#14b8a6', deco: 'bubbles',
    twist: 'Pearls cannot be matched — clear the tiles beneath them to drop them off the board.',
    power: { name: 'Tidal Wave', desc: 'Washes away the bottom two rows.' },
    words: 'sea wave tide reef coral fish shark whale crab shell pearl sand salt surf boat sail ship dive swim eel squid kelp ocean lagoon bay beach isle island anchor net oyster clam foam deep',
  },
  {
    id: 3, name: 'Ember Forge', tag: 'Hammer out every word',
    bg: ['#ffc78a', '#ff7b39', '#8f2318'], accent: '#ff6a1a', deco: 'embers',
    twist: 'Crates need to be smashed by clearing tiles right next to them.',
    power: { name: 'Meteor Shower', desc: 'Rains 10 meteors on crates, lava and other targets.' },
    words: 'fire ember ash heat hot flame forge iron steel anvil smoke coal lava burn spark blaze metal hammer smith melt glow red kiln ore gold tin copper ingot sword blade',
  },
  {
    id: 4, name: 'Clockwork City', tag: 'Every second counts',
    bg: ['#f5deb0', '#c99a5b', '#5d4126'], accent: '#d4a24c', deco: 'gears',
    twist: 'Time Bombs count down each move. Clear them in a match or word before they hit zero!',
    power: { name: 'Gear Spin', desc: 'Slices both diagonals through the board.' },
    words: 'clock time gear cog tick tock hour minute second alarm bell chime watch hand dial spring wheel bolt nut screw brass steam pipe valve engine motor robot wire crank lever',
  },
  {
    id: 5, name: 'Moonlit Hollow', tag: 'What hides in the mist?',
    bg: ['#b9a7ff', '#6a4fc9', '#22174f'], accent: '#a78bfa', deco: 'stars',
    twist: 'Fog hides tiles. Clear a tile next to a fogged one to reveal it.',
    power: { name: 'Lantern', desc: 'Lifts all fog and blasts a wide diamond.' },
    words: 'ghost moon night dark owl bat fog mist howl wolf spell witch crow grave tomb bone skull cloak candle eerie spook haunt shadow gloom raven cat hollow star dusk creep',
  },
  {
    id: 6, name: 'Emerald Ruins', tag: 'Ancient words, tangled vines',
    bg: ['#b7f0a1', '#3fb36b', '#145236'], accent: '#22c55e', deco: 'leaves',
    twist: 'Vines hold tiles in place. Use a vined tile in a move, or splash it with a word, to cut it free.',
    power: { name: 'Machete', desc: 'Hacks through three whole columns.' },
    words: 'vine jungle ruin stone idol temple tiger snake ape monkey parrot frog moss fern palm root leaf rain mud river map relic gem jade emerald torch rope path trail cave',
  },
  {
    id: 7, name: 'Sunscorch Dunes', tag: 'Vowels are scarce, gold is not',
    bg: ['#ffe9a3', '#f2b544', '#9a5a17'], accent: '#f59e0b', deco: 'sun',
    twist: 'Vowels are rare in the desert — words are harder to find, so matches matter.',
    power: { name: 'Sandstorm', desc: 'Sweeps away three whole rows.' },
    words: 'sand dune sun heat camel oasis palm date gold coin cactus dry dust wind tomb pyramid scarab sphinx mirage desert nomad tent spice silk jewel ruby lamp rug well',
  },
  {
    id: 8, name: 'Neon Arcade', tag: 'Go big or go home',
    bg: ['#ff8af1', '#7b3fe4', '#14093a'], accent: '#e879f9', deco: 'grid',
    twist: 'More letter blocks than ever — a world for word lovers.',
    power: { name: 'Laser Grid', desc: 'Fires two crossing laser lines across the board.' },
    words: 'neon game play win coin score level laser pixel glow light power bonus combo joy fun spin jump run race boss hero zap beam bit byte code disc arcade',
  },
  {
    id: 9, name: 'Starfall Nebula', tag: 'Gravity is optional',
    bg: ['#8fb3ff', '#3a3fb5', '#070b2e'], accent: '#60a5fa', deco: 'galaxy',
    twist: 'Gravity flips! Tiles fall up, then down again. Every trick you learned returns.',
    power: { name: 'Supernova', desc: 'A huge circular explosion.' },
    words: 'star moon sun comet orbit planet space nova galaxy nebula ray rocket mars venus earth void dust gas ring alien light astro cosmos meteor crater lunar solar sky dark',
  },
];
export const LEVELS_PER_WORLD = 30;
export const TOTAL_LEVELS = WORLDS.length * LEVELS_PER_WORLD;
export const worldOf = n => WORLDS[Math.floor((n - 1) / LEVELS_PER_WORLD)];
export const COLOR_NAMES = ['Ruby', 'Amber', 'Jade', 'Sapphire', 'Amethyst'];
