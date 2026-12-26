// Prompts for the DM Screen's Improvise panel (ideas.js rolls them). Every line
// is written for MundusMaker; none comes from a rulebook. `any` lines fit every
// period; the others add to it. Lines are read in play, so they stay short and
// say something a GM can use at once. {npc}, {place}, {faction}, {person},
// {family}, {given}, {street}, {word}, {tavern}, {root}, {town} and {group}
// are filled in when a line is rolled.

/** [job, what its numbers come from]. Fantasy names an SRD statblock. The others
 *  give a Call of Cthulhu occupation, weapons, and (modern) a V5 mortal:
 *  [template, attributes that matter, skills that matter]. */
export const JOBS = {
  fantasy: [
    ['Innkeeper', 'Commoner'], ['Stable hand', 'Commoner'], ['Blacksmith', 'Commoner'], ['Ferry keeper', 'Commoner'], ['Gravedigger', 'Commoner'],
    ['Hedge witch', 'Acolyte'], ['Tax collector', 'Noble'], ['Town crier', 'Commoner'], ['Caravan guard', 'Guard'], ['Gate guard', 'Guard'],
    ['Night watch sergeant', 'Guard'], ['Sellsword', 'Veteran'], ['Pickpocket', 'Bandit'], ['Smuggler', 'Bandit Captain'], ['Moneylender', 'Noble'],
    ['Candlemaker', 'Commoner'], ['Mapmaker', 'Commoner'], ['Herbalist', 'Commoner'], ['Midwife', 'Commoner'], ['Strolling player', 'Spy'],
    ['Minstrel', 'Commoner'], ['Temple acolyte', 'Acolyte'], ['Wandering priest', 'Priest'], ['Retired adventurer', 'Veteran'], ['Scribe', 'Commoner'],
    ['Hunter', 'Scout'], ['Poacher', 'Scout'], ['Rat catcher', 'Commoner'], ['Dock worker', 'Commoner'], ['Ship’s captain', 'Bandit Captain'],
    ['Noble’s steward', 'Noble'], ['Disgraced knight', 'Knight'], ['Bounty hunter', 'Scout'], ['Miller', 'Commoner'], ['Weaver', 'Commoner'],
    ['Shepherd', 'Commoner'], ['Cook', 'Commoner'], ['Pilgrim', 'Commoner'], ['Fence', 'Spy'], ['Hired thug', 'Thug'], ['Pit fighter', 'Gladiator'],
    ['Fortune teller', 'Commoner'], ['Locksmith', 'Commoner'], ['Apothecary', 'Commoner'], ['Court mage', 'Mage'], ['Cult recruiter', 'Cultist'],
  ],
  '1920s': [
    ['Speakeasy bartender', 'Bartender', ['Club, large (bat, poker)']], ['Bootlegger', 'Criminal', ['.38 revolver']], ['Beat cop', 'Police Officer', ['.38 revolver', 'Club, small (nightstick)']],
    ['Police detective', 'Police Detective', ['.38 revolver']], ['Newspaper reporter', 'Journalist', []], ['Press photographer', 'Photographer', []],
    ['Telephone operator', 'Secretary', []], ['Typist', 'Secretary', []], ['Librarian', 'Librarian', []], ['Antique dealer', 'Antiquarian', []],
    ['Professor of folklore', 'Professor', []], ['Undertaker', 'Doctor of Medicine', []], ['Country doctor', 'Doctor of Medicine', []], ['Night nurse', 'Nurse', []],
    ['Jazz trumpeter', 'Musician', []], ['Nightclub singer', 'Entertainer', []], ['Vaudeville magician', 'Entertainer', []], ['Taxi driver', 'Taxi Driver', []],
    ['Chauffeur', 'Chauffeur', []], ['Dock foreman', 'Sailor, merchant', ['Knife, medium (carving knife)']], ['Ship’s engineer', 'Engineer', []], ['Barnstormer', 'Pilot', []],
    ['Farmer', 'Farmer', ['12-gauge shotgun, double-barrel']], ['Drifter', 'Drifter', ['Knife, small (switchblade)']], ['Union organizer', 'Zealot', []], ['Minister', 'Member of the Clergy', []],
    ['Spirit medium', 'Occultist', []], ['Heir with nothing to do', 'Dilettante', []], ['Housekeeper', 'Butler or Maid', []], ['Lawyer', 'Lawyer', []],
    ['Bank clerk', 'Accountant', []], ['Private eye', 'Private Investigator', ['.38 revolver']], ['Hired muscle', 'Gangster', ['Brass knuckles', '.45 automatic']], ['Ward boss', 'Gangster Boss', ['.32 automatic']],
    ['Veteran selling matches', 'Soldier', []], ['Museum curator', 'Archaeologist', []], ['Asylum orderly', 'Nurse', ['Club, small (nightstick)']], ['Lighthouse keeper', 'Sailor, naval', []],
    ['Waitress at the lunch counter', 'Waiter or Waitress', []], ['Student behind on the rent', 'Student', []], ['Painter nobody buys', 'Artist', []], ['Pulp writer', 'Author', []],
  ],
  modern: [
    ['Rideshare driver', 'Taxi Driver', [], ['average', 'wits composure', 'Drive Streetwise Insight']], ['Night-shift nurse', 'Nurse', [], ['average', 'composure intelligence', 'Medicine Insight Awareness']],
    ['Barista', 'Waiter or Waitress', [], ['weak', 'charisma wits', 'Insight Persuasion Craft']], ['Club bouncer', 'Criminal', ['Brass knuckles'], ['average', 'strength stamina', 'Brawl Intimidation Awareness']],
    ['DJ', 'Entertainer', [], ['average', 'charisma wits', 'Performance Technology Streetwise']], ['Bartender', 'Bartender', [], ['average', 'charisma manipulation', 'Insight Streetwise Persuasion']],
    ['Paramedic', 'Nurse', [], ['average', 'composure dexterity', 'Medicine Drive Awareness']], ['Homicide detective', 'Police Detective', ['.38 revolver'], ['gifted', 'resolve wits', 'Investigation Insight Firearms']],
    ['Patrol officer', 'Police Officer', ['.38 revolver', 'Club, small (nightstick)'], ['average', 'strength composure', 'Firearms Brawl Streetwise']], ['Security guard', 'Police Officer', ['Club, small (nightstick)'], ['weak', 'stamina composure', 'Awareness Brawl Drive']],
    ['IT contractor', 'Hacker', [], ['average', 'intelligence resolve', 'Technology Investigation Science']], ['True crime podcaster', 'Journalist', [], ['average', 'charisma resolve', 'Investigation Persuasion Technology']],
    ['Graduate student', 'Student', [], ['weak', 'intelligence resolve', 'Academics Science Occult']], ['Real estate agent', 'Secretary', [], ['average', 'manipulation charisma', 'Persuasion Finance Subterfuge']],
    ['Tattoo artist', 'Artist', [], ['average', 'dexterity composure', 'Craft Streetwise Insight']], ['Social worker', 'Alienist', [], ['average', 'resolve charisma', 'Insight Persuasion Streetwise']],
    ['Street musician', 'Musician', [], ['weak', 'charisma dexterity', 'Performance Streetwise Survival']], ['Dealer', 'Criminal', ['Knife, small (switchblade)'], ['average', 'manipulation wits', 'Streetwise Subterfuge Larceny']],
    ['Food truck owner', 'Bartender', [], ['average', 'stamina charisma', 'Craft Drive Persuasion']], ['Bike courier', 'Athlete', [], ['average', 'dexterity stamina', 'Athletics Awareness Streetwise']],
    ['Night janitor', 'Drifter', [], ['weak', 'stamina wits', 'Awareness Stealth Craft']], ['Gallery owner', 'Dilettante', [], ['average', 'manipulation intelligence', 'Etiquette Finance Subterfuge']],
    ['Defense lawyer', 'Lawyer', [], ['gifted', 'manipulation intelligence', 'Persuasion Academics Subterfuge']], ['City council aide', 'Lawyer', [], ['average', 'manipulation wits', 'Politics Etiquette Subterfuge']],
    ['Morgue attendant', 'Doctor of Medicine', [], ['average', 'composure intelligence', 'Medicine Science Investigation']], ['Blood bank technician', 'Nurse', [], ['average', 'intelligence composure', 'Medicine Science Awareness']],
    ['Personal trainer', 'Athlete', [], ['average', 'strength stamina', 'Athletics Brawl Persuasion']], ['Motel clerk', 'Secretary', [], ['weak', 'composure wits', 'Awareness Subterfuge Streetwise']],
    ['Mechanic', 'Engineer', [], ['average', 'strength intelligence', 'Craft Drive Technology']], ['Pharmacist', 'Scientist', [], ['average', 'intelligence resolve', 'Medicine Science Academics']],
    ['Priest', 'Member of the Clergy', [], ['average', 'composure charisma', 'Insight Academics Occult']], ['Insurance investigator', 'Private Investigator', [], ['average', 'resolve wits', 'Investigation Finance Insight']],
    ['Hotel concierge', 'Butler or Maid', [], ['average', 'composure manipulation', 'Etiquette Streetwise Persuasion']], ['Retired teacher', 'Professor', [], ['weak', 'intelligence resolve', 'Academics Insight Leadership']],
    ['Conspiracy blogger', 'Occultist', [], ['weak', 'resolve intelligence', 'Occult Technology Investigation']], ['Private security contractor', 'Soldier', ['.45 automatic'], ['deadly', 'dexterity stamina', 'Firearms Brawl Awareness']],
    ['Delivery rider', 'Taxi Driver', [], ['weak', 'dexterity wits', 'Drive Streetwise Athletics']], ['Warehouse foreman', 'Drifter', ['Club, large (bat, poker)'], ['average', 'strength composure', 'Leadership Craft Brawl']],
    ['Estate lawyer’s clerk', 'Secretary', [], ['weak', 'intelligence composure', 'Finance Academics Etiquette']], ['Exotic pet dealer', 'Criminal', [], ['average', 'wits manipulation', 'Animal Ken Larceny Subterfuge']],
  ],
};
/** What a modern job means on a V5 sheet: { title, grade, attributes, skills }. */
export const v5Traits = ([title, , , [grade, attributes, skills] = ['average', '', '']]) => ({
  title, grade, attributes: attributes.split(' ').filter(Boolean),
  // "Animal Ken" is the one skill with a space in it
  skills: skills.replace('Animal Ken', 'Animal_Ken').split(' ').filter(Boolean).map((s) => s.replace('_', ' ')),
});

export const LOOKS = {
  any: [
    'Ink-stained fingers', 'A scar through one eyebrow', 'Clothes a size too large', 'A voice far younger than the face', 'One clouded eye', 'Hands that never stop moving',
    'A limp that comes and goes', 'An expensive ring, worn turned inward', 'Hair gone white early', 'A burn on the left hand', 'Freckles and a sunburnt nose', 'Immaculate shoes, frayed cuffs',
    'Smells of cloves and wet wool', 'Very tall, and stoops to hide it', 'Always a little out of breath', 'The heavy eyes of someone who does not sleep', 'A missing finger, and a different story each time',
    'Dressed for a party that ended hours ago', 'Mud to the knee', 'A nose broken more than once', 'Bitten nails, painted over', 'A smile with one gold tooth', 'Thin as a rail, eating constantly',
    'Broad shoulders and a very soft voice', 'A black armband, worn for a long time', 'A face you forget the moment you look away', 'Bandaged knuckles', 'Eyes of two different colors',
  ],
  fantasy: ['A guild brand on the wrist', 'Armor patched with three different metals', 'Beads braided into the hair', 'A hood that stays up indoors', 'Boots from a better life', 'A holy symbol worn smooth', 'Straw in the beard', 'A courtier’s bow and a beggar’s coat'],
  '1920s': ['A straw boater with a mended brim', 'Bobbed hair and a long cigarette holder', 'A campaign ribbon on a threadbare coat', 'A celluloid collar gone yellow', 'Spectacles mended with wire', 'A cough that came home from the war', 'A fur collar smelling of mothballs', 'Scuffed dancing shoes'],
  modern: ['Neon hair growing out at the roots', 'A hospital bracelet they forgot to cut off', 'Expensive headphones, never playing anything', 'Two phones, one always face down', 'A faded band tattoo', 'Scrubs under a winter coat', 'A lanyard turned so the name cannot be read', 'Sunglasses after dark'],
};

export const MANNERS = {
  any: [
    'Answers every question with a question', 'Whispers, even when there is no one near', 'Never quite finishes a sentence', 'Counts things under their breath', 'Uses your name too often', 'Agrees with whoever spoke last',
    'Laughs at the wrong moments', 'Stands a little too close', 'Will not sit with their back to a door', 'Apologizes before saying something awful', 'Gives directions nobody asked for', 'Eats while talking',
    'Checks the window every few minutes', 'Treats everyone like an old friend', 'Repeats the last two words you said', 'Bored by everything except money', 'Speaks slowly, as if to a child',
    'Starts three stories and finishes none', 'Cheerful about terrible things', 'Cannot keep a secret, and knows it', 'Always bargaining', 'Polite until crossed', 'Quotes a relative nobody has met',
    'Looks at your hands, not your face', 'Never says no, only “we shall see”', 'Takes offense at compliments', 'Writes everything down', 'Goes quiet when a certain name comes up',
  ],
};

export const WANTS = {
  any: [
    'To be gone before the week is out', 'To settle a debt without the family finding out', 'Somebody to believe them', 'A quiet life, and is paying for it', 'Their brother found', 'An introduction to someone important',
    'To get even with a former partner', 'To sell something they should not have', 'A witness', 'To be asked about their work', 'The last word in an old argument', 'Money, quickly, and no questions',
    'To protect someone who does not deserve it', 'Company', 'To get back into a place they were thrown out of', 'To know what you know', 'Proof', 'A favor that sounds small', 'To be forgiven', 'To be caught, almost',
    'To pass a warning to the right person', 'To hear that they did the right thing',
  ],
  fantasy: ['A royal pardon', 'A cure, whatever it costs', 'To see the sea once before they die', 'Their name struck from a contract'],
  '1920s': ['Passage out on the next steamer', 'A letter kept out of the papers', 'One more sitting with the medium', 'To hold on to the house until spring'],
  modern: ['A video taken down', 'To make rent by Friday', 'Somebody to walk them home', 'Their old life back, just as it was'],
};

export const HIDES = {
  any: [
    'Is using a dead person’s name', 'Has already sold you out', 'Saw it happen, and ran', 'Owes money to the wrong people', 'Is being blackmailed', 'Has a key that fits the door you need', 'Is related to the person you are looking for',
    'Wrote the anonymous letter', 'Is dying, and has told nobody', 'Reports to someone every night', 'Stole the thing they say was lost', 'Was paid to delay you', 'Knows where the body is', 'Started the rumor themself',
    'Is not the only one living here', 'Once did something terrible, and was thanked for it', 'Is afraid of a person in this room', 'Keeps a diary of everyone who comes through', 'Has something locked in the cellar', 'Has met you before, and hopes you forget',
    'Cannot read, and is ashamed of it', 'Is telling the truth, and knows how it sounds',
  ],
  fantasy: ['Deserted, and the army is looking', 'Carries a curse and wants someone to take it', 'Walked away from a noble name', 'Serves a god nobody here will speak of', 'Is spying for the next lord over'],
  '1920s': ['Runs liquor through the back room', 'Has not been the same since the war', 'Goes to meetings they cannot describe afterward', 'Belongs to a lodge that is not in the directory', 'Dreams about the sea every night', 'Informs for the Bureau'],
  modern: ['Is wearing a wire', 'Deleted the footage, but kept a copy', 'Has no records anywhere: no number, no address', 'Woke up last month with a week missing', 'Sells patient records', 'Has two small scars and does not remember why', 'Works for someone they have never met by daylight'],
};

/** Places: [kind, name patterns, three things to notice]. */
export const PLACES = {
  fantasy: [
    ['Tavern', ['{tavern}'], ['The sign shows a different animal from the name.', 'A dog sleeps across the cellar door and will not be moved.', 'The best table is always reserved, and always empty.']],
    ['Inn', ['{tavern} Inn'], ['Every room has a bell pull. One of them rings by itself.', 'The guest book goes back ninety years, all in one hand.', 'Supper is included. So is the landlord’s life story.']],
    ['Smithy', ['{family} Forge', '{given}’s Anvil'], ['A half-finished suit of armor stands in the corner, too tall for anyone in town.', 'The apprentice does all the talking; the smith only nods.', 'Horseshoes hang over every door, upside down.']],
    ['Apothecary', ['{family} Remedies', 'The Green Mortar'], ['Jars to the ceiling, with the labels facing the wall.', 'It smells of mint, and of something underneath the mint.', 'The scales are set wrong, in the customer’s favor.']],
    ['Shrine', ['Shrine of {root}'], ['The offerings are fresh, though nobody admits leaving them.', 'The statue’s hands have been mended in a different stone.', 'One candle is always lit. The keeper swears they do not light it.']],
    ['Bathhouse', ['The {word} Springs'], ['Steam, gossip and a strict rule about weapons.', 'The water has been running warmer every week.', 'A door at the back is marked for members.']],
    ['Gambling den', ['The {word} Die', 'Three Kings'], ['Everyone stops talking when the door opens.', 'The house never cheats. It does not need to.', 'Debts are written on the wall, first in chalk and then in paint.']],
    ['Bookshop', ['{given}’s Folios', 'The Chained Page'], ['Half the stock is chained. For thieves, says the owner.', 'A cat guards one particular shelf.', 'Somebody has written answers in the margins of every book.']],
    ['Stable', ['{family} Stables'], ['The horses will not settle in the end stall.', 'Good hay, fair prices and a loft full of runaways.', 'A carriage with a noble’s arms on the door, painted over.']],
    ['Pawnshop', ['{family} Exchange'], ['A tray of wedding rings, one for every year it has been open.', 'The owner remembers everything that ever came in, and who cried.', 'One shelf is not for sale, and is dusted daily.']],
    ['Watch house', ['{word} Gate Watch House'], ['Two cells, one of them used as a pantry.', 'The duty roster has the same name on it every night.', 'Wanted notices three deep on the wall.']],
    ['Mill', ['{family} Mill'], ['The wheel turns though the stream is low.', 'Flour on everything, except for one clean handprint.', 'The miller weighs each sack twice and writes down both numbers.']],
    ['Curiosity shop', ['{family} Curiosities'], ['Every clock tells a different time, and the owner can say why.', 'Nothing has a price on it. You are asked what you would miss.', 'A bell rings when somebody leaves, never when they come in.']],
    ['Market stall', ['{given}’s Barrow'], ['Everything is a bargain, and nothing has an owner’s mark left on it.', 'The stall is somewhere else every day. Regulars always find it.', 'A covered cage hangs at the back. Something in it hums.']],
  ],
  '1920s': [
    ['Speakeasy', ['{bar}'], ['You knock twice, wait, and ask for somebody who does not exist.', 'The piano player is better than a place like this deserves.', 'There are two back doors. The staff will show you one of them.']],
    ['Lunch counter', ['{given}’s Lunch'], ['Coffee is a nickel and the gossip is free.', 'The same man has sat on the end stool since the place opened.', 'The cook reads the obituaries aloud.']],
    ['Boarding house', ['{family} House'], ['Six lodgers, and five places set at breakfast.', 'No visitors after nine. The landlady counts shoes.', 'The top room is let by the year, to someone nobody has met.']],
    ['Hotel', ['Hotel {family}', 'The {word} House'], ['The elevator sticks between three and four, and only at night.', 'Two pages of the register are glued together.', 'A grand lobby, and peeling wallpaper one floor up.']],
    ['Garage', ['{family} Motors'], ['A hearse is up on blocks with its engine out.', 'They do honest work by day, and a little more by night.', 'Somebody has been sleeping in the back of the Ford.']],
    ['Drugstore', ['{family} Drug Company'], ['Soda fountain in front, and whiskey behind for those with a doctor’s note.', 'The poison book is signed by someone with beautiful handwriting.', 'Its telephone booth is where people make the calls they do not make at home.']],
    ['Newspaper office', ['The {town} Courier', 'The {town} Star'], ['The night editor keeps a drawer of stories they will never print.', 'The presses shake the whole street at two in the morning.', 'One year is missing from the bound back issues.']],
    ['Bookshop', ['{family}, Rare Books'], ['The catalogue lists a book the owner insists they never had.', 'Two armchairs. Nobody is allowed to use the second.', 'Everything worth having is in the back, under a cloth.']],
    ['Funeral parlor', ['{family} & Sons, Undertakers'], ['Business has been very good since October.', 'The preparation room has a new lock, on the outside.', 'The younger son faints at the sight of blood.']],
    ['Pawnshop', ['{family} Loan Office'], ['A row of medals in the window, cheaper every week.', 'The owner will not touch anything from the old estate.', 'A cello has been waiting there for its owner since the armistice.']],
    ['Movie theater', ['The {word} Theater'], ['The organist plays even when there is nobody in.', 'The last reel has gone missing, and no one will say of what.', 'Row H is roped off.']],
    ['Barbershop', ['{given}’s Barbershop'], ['Hot towels, a numbers game and the cleanest mirrors in town.', 'The third chair is kept for a man who has not come in since March.', 'Every secret in the ward passes through here before noon.']],
    ['Lodge hall', ['{group}'], ['The windows have been painted over from the inside.', 'Meetings are on Thursdays. The lights are on most other nights.', 'A robe has been hung out to dry.']],
    ['Boatyard', ['{family} Boat Works'], ['One hull is kept under canvas, and the men walk the long way around it.', 'They are paid to build by day and to look away by night.', 'Something has scratched the slipway, below the waterline.']],
    ['College department', ['Department of Antiquities', 'Department of Natural History', 'The {family} Reading Room'], ['The corridor smells of formaldehyde and pipe smoke.', 'One office has had its nameplate unscrewed.', 'The night porter will unlock anything for a cigar.']],
  ],
  modern: [
    ['Nightclub', ['Club {word}', '{word}'], ['The line moves only when the bouncer feels like it.', 'The bass hides every other sound.', 'The VIP stairs go down, not up.']],
    ['Dive bar', ['{bar}'], ['The jukebox has one song scratched off the list by hand.', 'A pale square on the wall shows where the mirror used to hang.', 'The regulars look up once, and only once.']],
    ['All-night diner', ['{given}’s Diner'], ['The waitress writes orders down and never reads them.', 'Booth six is always taken by the same couple, arguing quietly.', 'The clock runs ten minutes slow so that nobody feels late.']],
    ['Laundromat', ['{word} Wash'], ['One dryer has been running since yesterday.', 'The same missing poster is on the noticeboard in four designs.', 'Somebody leaves folded clothes for whoever needs them.']],
    ['Tattoo parlor', ['{word} Ink'], ['The artist will not do names.', 'A wall of designs, and one photograph turned around.', 'They close early at full moon, and say it is for the light.']],
    ['Storage units', ['{family} Self Storage'], ['Unit 114 pays in cash and is never opened by day.', 'A generator hums where there should not be one.', 'The gate log shows the same code twice, a minute apart.']],
    ['Motel', ['{word} Motel'], ['The ice machine is new. Nothing else is.', 'Room nine is let by the month: do not disturb.', 'The night clerk can tell a body bag from a suit bag.']],
    ['Corner store', ['{family} Market'], ['The owner has a camera on the street, and opinions.', 'They stock a surprising amount of salt.', 'Open until the last customer, who is always the same one.']],
    ['Gym', ['{word} Fitness'], ['Open around the clock, and busiest at four in the morning.', 'One trainer looks no older than in the opening-day photo.', 'There is a fist-sized hole in the concrete, framed.']],
    ['Art gallery', ['{family} Gallery'], ['The prices are not listed, and neither is one of the artists.', 'Everything is white except the floor of the back room.', 'Openings are invitation only, and start after sunset.']],
    ['Parking garage', ['{street} Parking'], ['Level four has been closed for repairs for two years.', 'The attendant’s booth is lit. The attendant is not in it.', 'Good sightlines, no phone signal.']],
    ['Clinic', ['{street} Walk-in Clinic'], ['The waiting room is full, and nobody is being called.', 'They pay for blood, and do not ask how often.', 'After midnight the doctor signs things without reading them.']],
    ['Funeral home', ['{family} Funeral Home'], ['Deliveries come at night. That is normal, they say.', 'The same family has owned it for six generations, and has the portraits to prove it.', 'The new cremator was paid for in cash.']],
    ['Hotel bar', ['The {word} Room'], ['Quiet, expensive, and everyone sits facing the door.', 'The pianist takes requests and hands back notes.', 'There is a private elevator behind the coats.']],
    ['Church hall', ['St. {given}’s Hall'], ['A support group meets in the basement. The sign does not say for what.', 'The donation box was broken open, and mended from the inside.', 'Somebody has painted over the windows on the north side.']],
  ],
};

/** What is going on there at this minute. */
export const NOW = {
  any: [
    'A private party has taken the whole place, and nobody is enjoying it.', 'The owner is arguing with someone in the back room, and losing.', 'It is closing for good at the end of the week.', 'Somebody has just been thrown out and is not leaving.',
    'A birthday. There is cake, and a chair left empty.', 'Everyone here has heard some news, and the group has not.', 'Money is missing, and the newest worker is being blamed.', 'A stranger is buying for the whole room.',
    'Two old enemies have come in at the same time.', 'They are hiding somebody upstairs.', 'It is quieter than it should be at this hour.', 'An inspector is due, and everyone is tidying away the wrong things.',
    'A child is lost here, and having a wonderful time.', 'Someone is waiting for the group. They gave a false name.', 'The person they came to see left five minutes ago, by the back.', 'Somebody has been taken ill, and is being told to go home quietly.',
  ],
  fantasy: ['Traveling players are rehearsing a play about somebody local.', 'The watch is searching every bag.', 'A bard is singing about last week’s battle, and has it all wrong.', 'Two pilgrims refuse to share a table, for reasons of doctrine.'],
  '1920s': ['A man in a good suit is counting the exits.', 'The radio is on, and nobody is talking over it.', 'Crates are going out of the back faster than they came in.', 'A telegram has come for someone who is not here yet.'],
  modern: ['A film crew is asking everyone to sign a release.', 'The card machine is down; it is all cash tonight.', 'Somebody has posted a terrible review, and the owner wants to find them.', 'Two people are filming the same thing from opposite corners.'],
};

export const RUMORS = {
  any: [
    '{npc} has been seen near {place} after dark, always alone.', 'Somebody is paying good money for anything that came out of {place}.', '{npc} came back from that trip a different person. Different, I tell you.',
    '{faction} are looking for somebody, and they are not asking nicely.', 'The water at {place} has gone bad, and they are hiding it.', '{npc} owes a fortune to {person}.', 'They found a body near {place} and buried it the same night.',
    'Nobody has seen {person} for a month, and the family will not talk about it.', 'You can get anything at {place} if you ask for {person}.', '{faction} and {npc} are not enemies at all. It is all for show.',
    'Nobody who sleeps at {place} remembers their dreams.', '{person} has come into money. A lot of money.', 'The dogs will not go near {place} any more.', '{npc} is leaving for good, and selling everything first.',
    'There is a room at {place} that is not on the plans.', 'The last person who asked about {npc} left in a hurry, without their luggage.', '{person} swears they heard their own name called from inside {place}.', '{faction} have a new leader, and nobody voted.',
  ],
  fantasy: [
    'The tax wagon never arrived, and nobody has reported it.', 'There is a light in the old tower again.', 'A shepherd found a scale as big as a shield, and sold it to {person}.', 'The priest at {place} has stopped saying the last line of the prayer.',
    'The bandits on the north road pay their bills. In very old coin.', '{person} won a sword at cards, and it whispers.', 'There is a door in the cellar of {place} that was not there at harvest.', 'The river ran backward on the night of the new moon.',
  ],
  '1920s': [
    'The still behind {place} blew up, and it was no accident.', 'The last lighthouse keeper did not drown. He walked.', '{person} bought three coffins, and only one was used.', 'The university is keeping something in the basement, on ice.',
    'The new doctor never studied medicine. He knows too much about other things.', 'A steamer put in at night, unloaded one crate and left without a pilot.', 'They stopped digging the tunnel, and nobody will say what they hit.', 'Half the choir quit in one week, and all of them gave the same reason.',
  ],
  modern: [
    'The building at {place} has a floor the elevator does not stop at.', '{person} deleted everything, all of it, in one night.', 'There is a club you can only find if somebody takes you.', 'Night staff at the hospital have started locking the blood bank.',
    'Three people swear they dated the same person. The dates are sixty years apart.', 'The police were told to leave {place} alone. Nobody says by whom.', 'That podcast stopped in the middle of an episode.', 'Every camera on {street} went down for the same eleven minutes.',
  ],
};

export const TRUTHS = [
  'True.', 'True, but it happened years ago.', 'Half true: it happened, but to somebody else.', 'Half true, and the missing half is the part that matters.', 'False, and somebody is spreading it on purpose.', 'False, but the teller believes every word.',
  'True, and worse than it sounds.', 'True, and the teller was there.', 'It was false until yesterday.',
];

/** Quests: [title, what is asked, where, steps]. A name filled in once stays the same through all four. */
export const QUESTS = {
  any: [
    ['The Sealed Box', 'Carry a sealed box to {place} before the week is out, and do not open it.', '{place}', ['Collect the box', 'Get it to {place} unopened', 'Find out who is following it']],
    ['Where Is {person}?', '{person} went to {place} three days ago and has not come back. Find them, quietly.', '{place}', ['Ask who saw them last', 'Search {place}', 'Decide what to tell the family']],
    ['A Debt Called In', '{person} owes a great deal, and has stopped answering the door. Bring back the money, or something worth as much.', 'the last place {person} was seen', ['Find {person}', 'Learn what the money was for', 'Settle it, one way or another']],
    ['One Night on Watch', 'Keep everyone out of {place} for one night. The last watch never came to collect their pay.', '{place}', ['Walk the place before dark', 'Last until morning', 'Find out what became of the last watch']],
    ['Nothing Is Missing', 'Get back what {faction} took. It is small, it is old, and nobody must know it was ever gone.', 'wherever {faction} feel safe', ['Find where it is kept', 'Take it without a fight', 'Put it back before it is missed']],
    ['The Go-Between', 'Carry one message to {faction}, and bring back an honest answer.', '{place}', ['Get a meeting', 'Deliver the message word for word', 'Work out what the answer really means']],
    ['Something in the Water', 'People who go to {place} are falling ill. Find out why, and make it stop.', '{place}', ['Talk to somebody who is ill', 'Trace what they had in common', 'Stop it at the source']],
    ['The Wrong Grave', 'Somebody else is buried under the name of {person}. Find out who, and where {person} went.', 'the graveyard, to begin with', ['Learn who arranged the burial', 'Put a name to the body', 'Find {person} alive']],
    ['Safe Passage', 'See {person} out of town by dawn. Someone will try to stop them.', 'the road out of town', ['Get {person} out of hiding', 'Choose a way out', 'Lose whoever is following']],
    ['Before the Hammer Falls', 'Buy back a family heirloom at {place} before {faction} do, and do not say who sent you.', '{place}', ['Get in without an invitation', 'Win it, or make sure the others cannot', 'Find out why they want it too']],
    ['The Quiet Witness', 'One person saw what happened at {place}, and has not spoken since. Get the truth out of them.', '{place}', ['Find out who the witness is', 'Earn their trust', 'Keep them alive long enough to say it twice']],
    ['Ahead of the Game', 'Find out what {faction} mean to do, and when.', 'wherever {faction} meet', ['Find somebody on the inside', 'Get hold of the plan', 'Leave no sign that anyone looked']],
  ],
  fantasy: [
    ['The Polite Bandits', 'Bandits are taxing the north road, courteously and with receipts. Make them stop.', 'the north road', ['Travel the road as bait', 'Follow them to their camp', 'Learn who writes the receipts']],
    ['Bells Under the Hill', 'Something rings beneath the old barrow at night. Go down and silence it.', 'the barrow', ['Find the way in', 'Reach the bell', 'Decide what to do about whoever is ringing it']],
    ['The Beast of {root}', 'A beast is taking cattle near {place}, and last week it took a shepherd. Bring back its head, or an explanation.', 'the hills near {place}', ['Read the tracks', 'Find the lair', 'Learn what drove it down from the hills']],
    ['Three Nights in Flower', 'A rare herb flowers near {place} for three nights a year, and a child needs it. Two nights are gone.', '{place}', ['Find somebody who has seen it grow', 'Reach it before moonset', 'Get it back fresh']],
    ['The Runaway Heir', 'A noble’s heir has run off with a troupe of players. Bring them home without a scandal.', 'the players’ next stop', ['Catch up with the troupe', 'Hear the heir’s side of it', 'Choose whose story to tell at home']],
    ['The Unpaid Dead', 'The dead at {place} will not lie still until an old promise is kept. Find out what was promised.', '{place}', ['Speak with the dead, or somebody who has', 'Find the other half of the promise', 'Keep it']],
    ['Toll of the River', 'Something under the bridge has started asking for payment. Come to terms with it.', 'the old bridge', ['Learn what it has been paid so far', 'Meet it', 'Make a bargain the town can live with']],
    ['A Saint’s Last Mile', 'Take a saint’s finger bone to its new shrine. Three towns along the way claim it is theirs.', 'the pilgrim road', ['Collect the relic', 'Get past the three towns', 'Decide where it belongs']],
  ],
  '1920s': [
    ['The Library of {person}', 'List every book in the house of the late {person}, and burn one of them unread.', 'a shuttered house outside {town}', ['List the books', 'Find the one that is not in the catalogue', 'Decide whether to burn it']],
    ['The Last Reel', 'A picture was shown once, and half the audience will not speak of it. Find the last reel.', 'the closed picture house', ['Find somebody who saw it', 'Trace the reel', 'Decide whether to watch it']],
    ['The Quiet Ward', 'A patient at the sanitarium writes letters in a hand that is not theirs. Find out whose.', 'the sanitarium outside {town}', ['Get inside', 'Match the handwriting', 'Learn who the letters are for']],
    ['The Medium of {street}', 'Prove that the medium on {street} is a fraud. The family is praying that you can.', '{street}', ['Get a seat at a sitting', 'Find out how it is done', 'Explain the part that is not a trick']],
    ['The Night Train', 'A case will change hands on the night train to {town}. Get to it first.', 'the night train', ['Find out who is carrying it', 'Make the exchange, or stop it', 'Open the case']],
    ['Cargo Unclaimed', 'A crate has been sitting on the dock for a month, and the watchmen keep quitting. Find its owner.', 'the freight dock', ['Read the shipping papers', 'Find out what the watchmen heard', 'Meet whoever comes to collect it']],
    ['The Third Diary', 'Three set out on the {family} expedition, and two came home. Find the diary of the third.', 'wherever the expedition’s trunks are stored', ['Talk to the two who came home', 'Find the trunks', 'Read the last entry']],
  ],
  modern: [
    ['The Phone Will Ring', 'Pick up a phone from {place} and hand it over before it rings again.', '{place}', ['Get the phone', 'Make the handover', 'Decide what to do if it rings first']],
    ['The Floor Between', 'One building on {street} has a floor the elevator does not stop at. Get in, and say what is there.', '{street}', ['Get the plans', 'Find the way up', 'Get out with proof']],
    ['Short by Six Pints', 'Somebody is stealing from the blood bank, and being careful about it. Find them before the police do.', 'the hospital', ['Check who was on shift', 'Follow the blood', 'Decide whether to stop it, or ask for a share']],
    ['Private View', 'Take one picture off the wall at {place} during a private view.', '{place}', ['Get on the guest list', 'Find out why that picture', 'Leave before anyone counts']],
    ['The Missing Episode', 'A podcast stopped in the middle of its story. Find the host, and the part that was never uploaded.', 'the host’s apartment on {street}', ['Listen for what is wrong in the last episode', 'Find the recording', 'Find the host']],
    ['Clean Slate', 'Make {person} disappear from every record: hospital, bank and phone. They will not say why.', 'three offices in one night', ['Get into the first office', 'Finish before morning', 'Find out who will come looking']],
    ['The Good Neighbor', 'Somebody on {street} has not aged in forty years of photographs. Find out who else has noticed.', '{street}', ['Find the photographs', 'Meet the neighbor', 'Get to the others who know']],
  ],
};
export const REWARDS = {
  any: ['A favor, to be called in once', 'Half now, half when it is done', 'A name they have been looking for', 'Somewhere safe to stay, for as long as they need it', 'An old debt forgotten', 'A letter of introduction, already signed'],
  fantasy: ['150 gp, and no questions', 'A horse each, with saddles', 'The pick of a dead uncle’s armory', 'A blessing, asked for by name', 'Free passage on any ship in the harbor'],
  '1920s': ['$50 and expenses', 'The use of a motorcar', 'A key to the closed stacks', '$100, in an unsigned envelope', 'The story, before anybody else prints it'],
  modern: ['$2,000 in cash', 'A clean passport', 'The code to a door nobody else knows about', 'Their names taken off a list', 'A car that is not registered to anyone'],
};
/** What the one who asked leaves out. */
export const CATCHES = {
  any: [
    'The one who asked is the one who did it.', 'Somebody else was hired for the same job, a day earlier.', 'There is no reward, and never was.', 'What they are looking for does not want to be found.', 'Doing it as asked will hurt somebody who did nothing wrong.',
    'They are being watched from the start, to see how they work.', 'The real danger is on the way back.', 'The one who asked will be dead by the time they return.', 'Everybody in town knows about it, and nobody will say so.', 'It could be settled with one honest conversation. Nobody has tried.',
    'It happened once before, and it ended badly.', 'Two people want opposite things from this, and both think they have hired the group.',
  ],
  fantasy: ['There is a curse on it, and the one who asked knows.', 'A god has an interest in how this ends.'],
  '1920s': ['The last people hired are in the sanitarium.', 'There are photographs, and somebody in the group is in one of them.'],
  modern: ['The one who asked does not exist on any record.', 'It is bait, and it was meant for somebody else.'],
};

export const POCKETS = {
  any: [
    'a stub of pencil, chewed', 'a key that fits nothing nearby', 'a folded list with three things crossed off', 'a handkerchief with somebody else’s initials', 'half a cracker in waxed paper', 'a lucky stone', 'a button torn from a good coat',
    'string, neatly coiled', 'a letter, opened and refolded many times', 'a small bone-handled knife', 'a pressed flower', 'a pair of loaded dice', 'a deck of cards with one missing', 'a child’s tooth in a twist of paper',
    'a bottle of something for the pain, nearly empty', 'a comb with broken teeth', 'a ring on a chain', 'a sketch of someone in the group', 'a pair of spectacles, not theirs', 'three candle ends',
  ],
  fantasy: ['a guild token, somebody else’s', 'a whistle that makes no sound', 'chalk in three colors', 'a pouch of grave dirt', 'a candle that was blessed, or so the seller said', 'a wax impression of a key', 'a page of spells used to wrap cheese', 'a wanted notice, folded small', 'an iron nail bent into a ring', 'a vial of lamp oil'],
  '1920s': ['a hip flask, half full', 'a ticket stub from the picture house', 'a matchbook with a telephone number inside', 'a streetcar transfer, punched today', 'a cigarette case with a dent where the bullet went', 'a photograph of a soldier', 'a racing form with one horse circled', 'a calling card, the name scratched out', 'a pawn ticket', 'a slip of paper with a street and a time', 'a rosary', 'a hotel key, never handed in'],
  modern: ['a phone at four percent', 'a second phone, switched off', 'a transit card', 'earbuds, one missing', 'a hotel key card with no hotel name', 'a parking stub from this morning', 'a memory stick on a lanyard', 'lip balm and a prepaid SIM', 'a folded prescription', 'a loyalty card one stamp short', 'a blood donor card', 'a lighter from a bar that burned down'],
};

/** Something happens: [key, label] and its lines. */
export const TWIST_PLACES = [['street', 'Out and about'], ['inside', 'Indoors'], ['travel', 'On the way'], ['fight', 'In a fight'], ['stuck', 'When they are stuck']];
export const TWISTS = {
  street: {
    any: [
      'Somebody shouts the name of one of the group. They mean someone else.', 'A child has been following them for three streets, and finally asks for help.', 'A funeral goes by. One mourner stares at them the whole way.', 'A street vendor swears they have already paid, and hands over a parcel.',
      'Two strangers are arguing, and each wants the group to say who is right.', 'The door they expected to be open is nailed shut, since this morning.', 'Somebody is putting up notices. The face on them is familiar.', 'An old friend turns up, delighted, and badly wants to get them away from here.',
      'The street empties in a few breaths. Nobody says why.', 'A window breaks overhead, and something lands at their feet.', 'Someone falls into step beside them and starts talking as if they had always been there.',
    ],
    fantasy: ['The watch closes the gate early and checks every hood.', 'A herald reads out a new law. One of them is breaking it.', 'Rats cross the square in a straight line, in daylight.', 'A duel is about to start, and one side is short a second.'],
    '1920s': ['A truck loses a crate on the corner. It smells of gin, and a policeman is coming.', 'A newsboy is shouting a headline about something they did last night.', 'The same motorcar goes past, slowly, for the third time.', 'A street preacher stops in mid-sentence and points at one of them.'],
    modern: ['All their phones buzz at once: an unknown number, and one address.', 'A traffic camera turns to follow them.', 'The power goes out for the whole block, except for one window.', 'Someone is streaming live, and the group is in the shot.'],
  },
  inside: {
    any: [
      'The lights go out for exactly one minute.', 'Somebody has just been sitting here. The chair is still warm.', 'A guest nobody invited is being very helpful.', 'There is one more coat on the hooks than there are people in the house.', 'A noise upstairs. Everyone is downstairs.',
      'The host is called away and does not come back.', 'A drawer that was locked is open, and whatever was in it is gone.', 'A smell of smoke, and no fire anyone can find.', 'Someone faints. When they wake, they ask for a person who died years ago.', 'A clock strikes the wrong hour, and one person goes pale.', 'Somebody has locked the door behind them.',
    ],
    fantasy: ['A portrait has been turned to face the wall since they came in.', 'The hearth fire leans toward one of the group.', 'A servant slips them a note: do not drink.'],
    '1920s': ['The telephone rings. The line is all static, and someone breathing.', 'The police raid the place, and half the room runs for the back.', 'The gramophone goes on playing after the record has ended.'],
    modern: ['The fire alarm goes off. The doors do not unlock.', 'Every camera in the building has been unplugged, and recently.', 'A delivery arrives in one of their names. Nobody ordered it.'],
  },
  travel: {
    any: [
      'The bridge ahead is out. The way around goes past somewhere they were warned about.', 'A traveler going the other way begs them to turn back, and will not say why.', 'Someone stopped here within the hour and left in a hurry.', 'The map is wrong. It was right yesterday.', 'A storm drives them to share shelter with strangers.',
      'One of their bags is not theirs.', 'Birds rise from the trees ahead, all at once.', 'A signpost has been turned around.', 'Someone is lying in the road. It looks like a trap, and they really are hurt.', 'They pass the same lone tree twice.', 'A light keeps pace with them, off to one side.',
    ],
    fantasy: ['A toll gate that was not here last month, and the soldiers wear no badge.', 'A riderless horse, saddled, with blood on the stirrup.', 'A ring of standing stones, one of them freshly washed.'],
    '1920s': ['The car boils over a mile short of the only farmhouse for hours.', 'The conductor counts the passengers twice, and gets one too many.', 'The train stops in the dark between stations. Somewhere, a door opens.'],
    modern: ['The GPS insists on a road that is not on any map.', 'A patrol car pulls them over, and the badge number does not exist.', 'The last gas station for an hour is open, lit and empty.'],
  },
  fight: {
    any: [
      'Somebody innocent walks straight into the middle of it.', 'One of the enemy recognizes one of the group, and hesitates.', 'Something catches fire.', 'The floor is giving way. One more heavy step will do it.', 'An enemy throws down their weapon and offers what they know.', 'Help arrives, for the wrong side.', 'The light goes out.',
      'The thing everyone is fighting over breaks loose and starts to slide away.', 'One enemy runs. They are going to tell somebody.', 'The leader falls, and the rest fight harder.', 'A third party arrives and attacks everyone.', 'Somebody’s weapon breaks, or jams, or sticks fast.',
    ],
    fantasy: ['A spell goes wide, and something that was asleep is not any more.', 'A horn answers from the hill.', 'The horses bolt, taking the packs with them.'],
    '1920s': ['A flash and a pop: somebody has just taken a photograph.', 'A siren, two streets away and getting closer.', 'A lamp goes over, and the kerosene is spreading.'],
    modern: ['Someone is filming from a window.', 'The sprinklers come on.', 'A car alarm starts, and then every car alarm on the street.'],
  },
  stuck: {
    any: [
      'Someone they have already met comes back with the thing they left out.', 'A letter arrives, sent before any of this began.', 'A witness changes their story, and the new one has a name in it.', 'The person they suspect comes to them and asks for help.', 'Somebody else is asking the same questions, one step behind them.',
      'The other side makes a mistake: something is dropped, left open or said aloud.', 'Something they have carried for days turns out to unscrew.', 'A rival offers to trade, one answer for one answer.', 'A small thing from the first scene turns up again where it should not be.', 'The enemy loses patience and moves first. Whoever they send can be caught.',
      'A child saw everything, and nobody thought to ask.', 'Somebody who was about to talk is found dead. Their pockets talk instead.',
    ],
    fantasy: ['A priest breaks the seal of confession, and weeps over it.', 'A drunk sings the old ballad, with a verse nobody else knows.', 'A raven brings back the message they sent. It has been opened.'],
    '1920s': ['An old clipping shows a face they know, forty years too young.', 'The telephone operator listened in, and it is weighing on her.', 'A pawn ticket turns up. The shop is still holding the thing.'],
    modern: ['The deleted message is still in somebody’s backup.', 'Doorbell footage from across the street shows who really came home.', 'A parking ticket puts the wrong car in the right place.'],
  },
};

/** A clue: what it is, where it is, and the catch. */
export const CLUES = {
  what: {
    any: [
      'A letter, never sent', 'A torn page from a diary', 'A key with a number stamped on it', 'A map with one place scratched out', 'A receipt for something nobody admits buying', 'A list of names, some crossed out', 'A glove, the left one', 'A ring with the wrong initials inside',
      'A child’s drawing of something the child cannot have seen', 'Muddy footprints that stop halfway across the room', 'A book with a message pricked in pins under the letters', 'An account book with one page cut out cleanly', 'A lock of hair tied with thread',
    ],
    fantasy: ['A wax seal, broken and badly mended', 'A prayer written backward', 'An arrowhead of foreign make', 'A holy symbol with the face filed off'],
    '1920s': ['A photograph with one face burned out', 'A telegram of three words', 'A matchbook from a club that closed last year', 'A wax cylinder with a voice on it', 'A ticket for a train that does not stop here', 'A page of library call numbers'],
    modern: ['A cracked phone with one unread message', 'A memory stick taped under a drawer', 'A staff pass for a company with no website', 'A prescription in somebody else’s name', 'A photo whose date stamp is next week', 'A doorbell recording, eleven seconds long', 'A notebook of license plates'],
  },
  where: {
    any: [
      'sewn into a coat lining', 'under a loose floorboard', 'in the pocket of the person who reported it missing', 'between two pages of a hymn book', 'at the bottom of a flower pot', 'behind a picture that hangs slightly crooked', 'in the ashes of a cold fire, half burned', 'in plain sight on the mantelpiece',
      'in the hand of the dead', 'left on their own doorstep', 'in a locked box with the key in the lock', 'among things waiting to be thrown out',
    ],
    fantasy: ['in the offering bowl of a shrine', 'in a saddlebag', 'under an altar cloth'],
    '1920s': ['in a locker at the railroad station', 'inside the horn of a gramophone', 'in the sweatband of a hat'],
    modern: ['in the glovebox of an abandoned car', 'in a shared folder nobody emptied', 'behind a vending machine'],
  },
  catch: [
    'It is genuine, but it has been planted.', 'Half of it is missing, and someone nearby has the other half.', 'It points at someone they like.', 'It was meant for somebody else, who is on the way to collect it.', 'It proves the opposite of what they believed.', 'Whoever hid it was not hiding it from them.',
    'It is in the handwriting of someone they trust.', 'It is older than it has any right to be.', 'It only makes sense beside something they have already seen.', 'Someone saw them take it.', 'It is a copy. A good one.', 'The date on it is wrong, and the mistake is deliberate.',
  ],
};

/** The rarities a magic item may have in each size of find. */
export const RARITIES = { modest: ['common'], good: ['common', 'uncommon'], rich: ['uncommon', 'rare'], hoard: ['rare', 'very rare'] };
/** Finds for a fantasy party. Values are in gold pieces and are our own. */
export const TREASURE = {
  tiers: [['modest', 'A modest find'], ['good', 'A good find'], ['rich', 'A rich find'], ['hoard', 'A hoard']],
  valuables: [
    'a silver cup chased with dolphins', 'a string of river pearls', 'a carved bone comb', 'a mirror in a gilded frame', 'a bolt of blue silk, water-stained at one end', 'a jeweled dagger, too soft to use', 'a painted icon with a cracked panel', 'a set of amber chessmen, one pawn replaced in wood',
    'an uncut garnet the size of a thumbnail', 'a gold brooch shaped like a heron', 'a map drawn on vellum, beautiful and wrong', 'a music box that plays half a tune', 'a robe with real silver thread', 'an ivory-colored horn banded in brass', 'a pair of enamel earrings', 'a bronze lamp shaped like a sleeping fox',
    'a book of hours with one page missing', 'a clear crystal with something dark inside', 'a chain of office from a town that no longer exists', 'a tapestry of a hunt, small enough to roll up',
  ],
  oddities: [
    'a jar of buttons, every one different', 'a letter addressed to one of the group', 'a birdcage, the door wired shut', 'a wooden leg with a hollow heel', 'a list of debts, all of them paid but one', 'a doll with a lock of real hair', 'a flute that nobody can get a note out of', 'someone else’s portrait, defaced',
    'a sealed jar of seawater, far from the sea', 'a very good cheese', 'a key made of glass', 'a crown made of paper and glue',
  ],
};

/** Weather: how likely each kind of day is, by climate and season, and what it does. */
export const SEASONS = [['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Autumn'], ['winter', 'Winter']];
export const CLIMATES = [['temperate', 'Temperate'], ['coast', 'Windy coast'], ['cold', 'Cold north'], ['dry', 'Hot and dry'], ['tropic', 'Tropical']];
export const DAYS = {
  clear: { days: ['Clear sky, long shadows', 'Bright and still', 'Not a cloud'], effect: 'Sound and sight carry a long way.', warm: 1 },
  fair: { days: ['High clouds and a light breeze', 'Sun and cloud by turns', 'A pleasant, ordinary day'], effect: 'Nothing in the way of travel.' },
  gray: { days: ['Low gray cloud from edge to edge', 'Overcast, waiting for rain', 'A flat white sky'], effect: 'Flat light: no shadows, and no sun to steer by.', warm: -1 },
  drizzle: { days: ['Fine drizzle all day', 'Mist and spitting rain', 'Drizzle that never quite stops'], effect: 'Everything is damp by evening, and tracks hold well.', warm: -2 },
  rain: { days: ['Steady rain', 'Hard rain since before dawn', 'Rain in sheets, with short breaks'], effect: 'Roads turn to mud, and fires will not catch.', warm: -3 },
  storm: { days: ['Thunder from noon, and then the sky breaks', 'A black line on the horizon, here by dusk', 'Lightning, hail and wind'], effect: 'Thunder hides noise, and lightning shows everything for a heartbeat.', warm: -2 },
  fog: { days: ['Thick fog until midday', 'Fog that comes back at dusk', 'White fog, dead quiet'], effect: 'Nobody sees farther than a stone’s throw.', warm: -2 },
  wind: { days: ['A hard wind from one quarter all day', 'Gusts that slam doors', 'Dry, restless wind'], effect: 'It carries off voices, along with hats, papers and tent pegs.', warm: -1 },
  snow: { days: ['Light snow, settling', 'Heavy flakes and no wind', 'Snow in the night, bright by morning'], effect: 'Tracks are plain to anyone who follows.', warm: -5 },
  blizzard: { days: ['Driving snow. You cannot see your own feet', 'A blizzard that will not let up before dark'], effect: 'Travel is dangerous. Shelter is all that matters.', warm: -9 },
  frost: { days: ['Hard frost and a pale sun', 'Bitter cold, ice on every puddle'], effect: 'Water freezes in the bucket, and every step crunches.', warm: -6 },
  heat: { days: ['Heat like a hand on the back of the neck', 'Airless, baking heat', 'Too hot to touch metal by noon'], effect: 'Tempers are short, and nobody moves fast at midday.', warm: 6 },
  dust: { days: ['A brown wall of dust by afternoon', 'Dust on the wind, and grit in everything'], effect: 'Eyes and throats burn. A covered face surprises no one.', warm: 3 },
};
export const WEATHER = {
  temperate: {
    spring: [11, { clear: 3, fair: 4, gray: 2, drizzle: 3, rain: 3, storm: 1, fog: 1, wind: 2 }], summer: [22, { clear: 5, fair: 5, gray: 1, rain: 2, storm: 2, heat: 2 }],
    autumn: [10, { clear: 2, fair: 3, gray: 3, drizzle: 3, rain: 3, fog: 3, wind: 3, storm: 1 }], winter: [2, { clear: 2, gray: 4, rain: 2, drizzle: 2, fog: 2, snow: 3, frost: 3, wind: 1 }],
  },
  coast: {
    spring: [9, { fair: 3, gray: 3, drizzle: 4, rain: 3, fog: 3, wind: 4, storm: 1 }], summer: [18, { clear: 3, fair: 4, gray: 2, drizzle: 2, fog: 3, wind: 3, storm: 1 }],
    autumn: [10, { fair: 2, gray: 3, drizzle: 3, rain: 4, fog: 3, wind: 4, storm: 3 }], winter: [3, { gray: 4, drizzle: 2, rain: 4, fog: 2, wind: 4, storm: 3, snow: 2 }],
  },
  cold: {
    spring: [1, { clear: 2, fair: 2, gray: 3, rain: 2, snow: 3, frost: 3, wind: 2 }], summer: [12, { clear: 3, fair: 4, gray: 3, drizzle: 2, rain: 2, wind: 2, fog: 1 }],
    autumn: [0, { clear: 1, gray: 3, rain: 1, snow: 4, frost: 3, wind: 3, blizzard: 1 }], winter: [-14, { clear: 2, gray: 3, snow: 4, frost: 4, blizzard: 3, wind: 1 }],
  },
  dry: {
    spring: [24, { clear: 6, fair: 3, wind: 3, dust: 2, storm: 1 }], summer: [36, { clear: 4, heat: 7, dust: 3, wind: 1 }],
    autumn: [26, { clear: 6, fair: 3, wind: 2, dust: 2, heat: 1 }], winter: [14, { clear: 6, fair: 4, gray: 1, wind: 2, rain: 1 }],
  },
  tropic: {
    spring: [28, { clear: 3, fair: 3, rain: 4, storm: 3, heat: 3, fog: 1 }], summer: [30, { fair: 2, rain: 5, storm: 5, heat: 3, gray: 2 }],
    autumn: [28, { fair: 2, rain: 5, storm: 4, gray: 2, fog: 1, heat: 1 }], winter: [26, { clear: 5, fair: 5, rain: 2, heat: 1, fog: 1 }],
  },
};

/** Pools for the names of real-world bars, clubs and brands. */
export const WORDS = {
  fantasy: ['Amber', 'Silver', 'Hollow', 'Copper', 'Winter', 'Crooked', 'Seven', 'Lantern', 'Old', 'Thorn', 'Saffron', 'Raven'],
  '1920s': ['Empire', 'Orpheum', 'Majestic', 'Bijou', 'Rialto', 'Strand', 'Crescent', 'Commodore', 'Monarch', 'Paragon', 'Regent', 'Alhambra'],
  modern: ['Velvet', 'Halogen', 'Static', 'Ember', 'Nocturne', 'Sapphire', 'Vantage', 'Onyx', 'Paradise', 'Mercury', 'Echo', 'Starlite'],
};
export const BAR_ADJ = ['Blue', 'Green', 'Silver', 'Broken', 'Last', 'Velvet', 'Paper', 'Lucky', 'Black', 'Second', 'Copper', 'Quiet'];
export const BAR_NOUN = ['Lantern', 'Parrot', 'Slipper', 'Anchor', 'Canary', 'Door', 'Clover', 'Peacock', 'Match', 'Orchid', 'Bell', 'Ferry'];
/** Who and where to put in a rumor when the world has no factions or locations yet. */
export const BODIES = {
  fantasy: ['the tanners’ guild', 'the temple wardens', 'the river pilots', 'the salt merchants', 'the old families', 'the night watch'],
  '1920s': ['the dock union', 'the men from the lodge', 'the Prohibition agents', 'the university trustees', 'the shipping company', 'the ladies’ temperance league'],
  modern: ['the building’s owners', 'the people from the gallery', 'the harbor police', 'the new neighbors', 'the security firm', 'the church on the corner'],
};
export const SPOTS = {
  fantasy: ['the old mill', 'the east gate', 'the crypt under the chapel', 'the ferry landing', 'the hanging tree', 'the empty manor'],
  '1920s': ['the old cannery', 'the boarding house on the hill', 'the freight yard', 'the lighthouse', 'the closed sanitarium', 'the old lodge hall'],
  modern: ['the closed subway station', 'the parking garage', 'the storage units', 'the shuttered hotel', 'the twenty-four-hour clinic', 'the overpass'],
};
