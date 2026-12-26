// Suggestions for the V5 creator's "Build one for me" (vtmauto.js). Every line
// is written for MundusMaker; the rules' own names come from systems/vtm5.json.
// Each has to fit its box on the drawn sheet (familiar.js), which a test measures.

/** Jobs of ideatables.js that did not exist before a year, so nobody who died earlier had one. */
export const SINCE = {
  'Rideshare driver': 2012, 'True crime podcaster': 2010, 'Food truck owner': 2008, 'Conspiracy blogger': 2002, 'IT contractor': 1990, 'Private security contractor': 1990,
  'Delivery rider': 1980, DJ: 1975, 'Personal trainer': 1975, 'Bike courier': 1970, Paramedic: 1970, 'Club bouncer': 1945, 'Blood bank technician': 1945, 'Motel clerk': 1945, 'City council aide': 1945,
};

export const SPECIALTIES = {
  Athletics: ['Climbing', 'Sprinting', 'Parkour', 'Throwing'], Brawl: ['Dirty fighting', 'Chokeholds', 'Bar fights', 'Boxing'], Craft: ['Carpentry', 'Engines', 'Cooking', 'Metalwork'],
  Drive: ['Getaways', 'Motorcycles', 'Heavy trucks', 'City streets'], Firearms: ['Handguns', 'Shotguns', 'Hunting rifles', 'Quick draw'], Larceny: ['Pickpocketing', 'Alarms', 'Safes', 'Forged papers'],
  Melee: ['Knives', 'Bats', 'Improvised weapons', 'Swords'], Stealth: ['Crowds', 'Tailing', 'Rooftops', 'Silent movement'], Survival: ['City nights', 'Tracking', 'Finding shelter', 'Rough weather'],
  'Animal Ken': ['Dogs', 'Rats', 'Crows', 'Horses'], Etiquette: ['High society', 'Elysium', 'Courtrooms', 'Backstage'], Insight: ['Lies', 'Fears', 'Desires', 'Grief'],
  Intimidation: ['Quiet threats', 'Looming', 'Blackmail', 'Stare-downs'], Leadership: ['Night crews', 'Crises', 'Pep talks', 'Protests'], Performance: ['Piano', 'Stand-up', 'Speeches', 'Singing'],
  Persuasion: ['Fast talk', 'Negotiation', 'Sob stories', 'Haggling'], Streetwise: ['Drug trade', 'Fences', 'Club scene', 'Gangs'], Subterfuge: ['Playing innocent', 'False names', 'Bluffing', 'Half-truths'],
  Academics: ['History', 'Law', 'Literature', 'Theology'], Awareness: ['Ambushes', 'Faces', 'Small noises', 'Hidden weapons'], Finance: ['Laundering', 'Auctions', 'Real estate', 'Bookkeeping'],
  Investigation: ['Crime scenes', 'Missing persons', 'Paper trails', 'Interviews'], Medicine: ['First aid', 'Pharmacology', 'Autopsies', 'Blood work'], Occult: ['Kindred lore', 'Hauntings', 'Folk magic', 'Cults'],
  Politics: ['City hall', 'Unions', 'Kindred courts', 'Favors owed'], Science: ['Chemistry', 'Forensics', 'Biology', 'Geology'], Technology: ['Phones', 'Cameras', 'Networks', 'Repairs'],
};

/** What a predator type's open specialty may be, by the hint the data gives. */
export const OPEN_SPECIALTIES = {
  'a specific animal': ['Dogs', 'Rats', 'Cattle', 'Horses'], 'a specific tradition': ['Street witchcraft', 'Spiritualism', 'Root work'],
  'a specific entertainment field': ['Stage magic', 'Live streaming', 'Preaching'], 'a specific scene': ['Punk', 'Goth', 'Techno', 'Biker'],
};

/** [the conviction, the mortal who stands for it, a word about them]. */
export const CONVICTIONS = [
  ['Never harm a child', 'my niece', 'Still saves me a seat at her recitals.'],
  ['Never leave someone to die alone', 'a hospice nurse', 'Sat with my mother at the end.'],
  ['Never kill someone who has given up', 'a retired boxing coach', 'Taught me when to stop.'],
  ['Always pay what I owe', 'a pawnbroker', 'Once gave me a month I had not earned.'],
  ['Never lie to someone who trusts me', 'my old sponsor', 'Picks up the phone at any hour.'],
  ['Protect those who cannot fight back', 'a shelter volunteer', 'Knows every name on the block.'],
  ['Never turn away someone who asks for help', 'a street medic', 'Stitched me up twice and never asked.'],
  ['Never use the Blood to make someone love me', 'the person I nearly married', 'Thinks I moved away.'],
  ['Never take more than they can spare', 'a corner grocer', 'Lets the whole street pay next week.'],
  ['Punish those who prey on the helpless', 'a public defender', 'Takes the cases nobody else will.'],
  ['Keep every promise made to the dead', 'my best friend’s daughter', 'Has the same laugh.'],
  ['Never destroy something beautiful', 'a mural painter', 'Repaints the same wall every spring.'],
  ['Never let an innocent take the blame', 'a local reporter', 'Still looking into how I vanished.'],
  ['Never strike first', 'my old teacher', 'Expected better of me, and still does.'],
  ['Never serve a bully', 'a union organizer', 'Got fired twice for being right.'],
  ['Always give a fair warning', 'a night bus driver', 'Waves whenever I walk past.'],
];

export const AMBITIONS = ['To hold a domain of my own', 'To learn who owns my sire', 'To be owed a favor by the Prince', 'To buy back my childhood home', 'To learn who wanted me dead', 'To be free of my sire’s debts',
  'To build a haven nobody can take', 'To guard my family, unseen', 'To finish what death cut short', 'To outlast everyone who laughed'];
export const DESIRES = ['To hear a familiar voice tonight', 'A safe place to feed', 'To settle a small debt', 'An invitation to Elysium', 'To know who followed me home', 'New papers and a new name',
  'To see whether they kept my photo', 'To win back a little respect', 'To get out of a promise', 'One quiet night'];

export const LOOKS = ['Dressed for the decade they died in', 'Never quite blinks', 'A face you forget the moment you look away', 'Immaculate shoes, frayed cuffs', 'Pale under good make-up', 'A voice far younger than the eyes',
  'Still wears a wedding ring', 'Cold hands, always in pockets', 'A scar through one eyebrow that will never fade', 'Breathes only to speak', 'A sailor’s tattoo, gone blue with age', 'Stands too still in a crowd',
  'Sunglasses after dark', 'One clouded eye', 'Two phones, one always face down', 'A nose broken more than once'];

/** The sect most of a clan's Kindred would name. */
export const SECTS = {
  Brujah: 'Anarch', Gangrel: 'Anarch', 'The Ministry': 'Anarch', Caitiff: 'Anarch', 'Thin-blood': 'Anarch',
  Hecata: 'Unaligned', Ravnos: 'Unaligned', Salubri: 'Unaligned', Tzimisce: 'Autarkis',
};

/** [advantage, how readily it is picked, most dots to put in it]. */
export const MERITS = [['Resources', 6, 3], ['Haven', 6, 3], ['Contacts', 5, 3], ['Allies', 5, 3], ['Herd', 4, 3], ['Mask', 4, 2], ['Mawla', 3, 3], ['Retainers', 3, 2], ['Status', 3, 2], ['Influence', 3, 2], ['Fame', 1, 2],
  ['Beautiful', 1.5], ['Security System', 1.5, 2], ['Hidden Armory', 1, 1], ['Library', 1, 2], ['Luxury', 1], ['Check the Trunk', 1.5], ['City Secrets', 1.5], ['Bloodhound', 1.5], ['Vessel Recognition', 1],
  ['High-Functioning Addict', 0.7], ['Bond Resistance', 1, 2], ['Eat Food', 1], ['Linguistics', 1.5, 1]];
export const FLAWS = [['Enemy', 6, 2], ['Adversary', 4, 2], ['Dark Secret', 4, 2], ['Suspect', 3], ['Disliked', 3], ['Known Corpse', 3], ['Stalkers', 3], ['Prestation Debts', 3], ['Shared', 2, 1], ['Creepy', 2], ['Prey Exclusion', 2],
  ['Bond Junkie', 1], ['Long Bond', 1], ['Folkloric Bane', 1.5], ['Folkloric Block', 1.5], ['Stench', 1], ['Addiction', 1], ['Knowledge Hungry', 2], ['Risk-Taker', 2], ['Living in the Past', 4], ['Archaic', 2]];

/** Who or what a pick stands for. */
export const NOTES = {
  Contacts: ['a night nurse', 'a bored desk sergeant', 'a pawnbroker', 'a court clerk', 'a doorman', 'a tow truck driver'],
  Allies: ['old friends from the docks', 'a neighborhood watch', 'a motorcycle club', 'the staff of a night shelter'],
  Herd: ['a late-night book club', 'regulars at a bar', 'a support group', 'an overnight gym crowd'],
  Mawla: ['my sire’s oldest friend', 'an elder who collects favors', 'the one who taught me to hunt'],
  Retainers: ['a former student who asks no questions', 'a driver who owes me everything', 'a doorman who sees everything'],
  Influence: ['the port', 'the local press', 'the night court', 'a hospital board'], Status: ['known at Elysium', 'a useful go-between', 'trusted with small errands'],
  Haven: ['a converted boathouse', 'the top floor of a closed hotel', 'a room behind a laundry', 'a dry cellar'], Mask: ['a dead cousin’s papers', 'a quiet consultant', 'someone who works nights'],
  Fame: ['a local stage name', 'a face from an old advertisement'], Linguistics: ['Spanish', 'Arabic', 'Tagalog', 'Polish', 'Cantonese', 'French'],
  Enemy: ['a detective still on my case', 'a hunter with my photo', 'the brother of someone I hurt', 'a landlord with a long memory'],
  Adversary: ['another childe of my sire', 'a Kindred I poached from', 'someone who wanted my place'],
  'Dark Secret': ['I left a witness alive', 'I was at the fire', 'I took a victim’s name'],
  'Prey Exclusion': ['nurses', 'the homeless', 'parents', 'the devout'], 'Folkloric Bane': ['silver', 'garlic', 'rowan wood'], 'Folkloric Block': ['spilled salt', 'running water', 'church bells'],
  Addiction: ['alcohol', 'stimulants', 'painkillers'],
};
