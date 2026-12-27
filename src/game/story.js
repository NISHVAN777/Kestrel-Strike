// Branching mission: each node spawns a wave, then either moves on or puts the call to the player.
const OW = 'OVERWATCH', JU = 'JUNO', SE = 'SERAPH';
export const STORY = {
  start: {
    title: 'First contact', lines: [[OW, 'Kestrel One, Overwatch. Three Vanta fighters inbound from the north ridge. The bay is yours to hold.'], [JU, 'Juno is five minutes out. Try to leave me something.']],
    spawn: [['bandit', 3]],
    then: { who: OW, ask: 'The formation just split. Bombers going low up the west coast, escorts staying high. Your call, Kestrel.', options: [['Take the bombers', 'bombers'], ['Take the escorts', 'escorts']] },
  },
  bombers: {
    title: 'Stop the bombers', lines: [[OW, 'Copy, bombers. If they reach downtown they will release. Stop them short.'], [JU, 'I will keep the escorts busy as long as I can.']],
    spawn: [['bomber', 3], ['bandit', 2]], set: { junoHurt: true },
    then: { who: JU, ask: 'Juno here, I am hit and trailing smoke. Two on my tail over the water.', options: [['Hold on, I am coming', 'rescue'], ['Break off, I will press on', 'press']] },
  },
  escorts: {
    title: 'Clear the high cover', lines: [[OW, 'Copy, escorts. Juno will take the bombers.'], [JU, 'That is a lot of bombers for one jet. Going in.']],
    spawn: [['bandit', 5]], after: { city: -25, lines: [[OW, 'One bomber got past Juno. Downtown is burning, but the line is holding.']] },
    then: { who: JU, ask: 'I am out of missiles and they are still on me. Kestrel, are you free?', options: [['On my way, Juno', 'rescue'], ['Head home, I will finish it', 'press']] },
  },
  rescue: {
    title: 'Cover Juno', lines: [[JU, 'Never been so glad to see an orange tail.']], wing: true, spawn: [['bandit', 4]],
    then: { who: SE, ask: 'So you are the one they talk about. I am Seraph. Send your friend away and face me alone.', options: [['Juno, stay clear. This one is mine', 'duel'], ['Juno, stay on my wing', 'together']] },
  },
  press: {
    title: 'Press the attack', lines: [[JU, 'Understood. Good luck out there.'], [OW, 'Second bomber cell coming up the west coast with escort.']], spawn: [['bomber', 2], ['bandit', 3]],
    then: { who: SE, ask: 'Alone already? You sent your wingman home. I am Seraph. Come up and find me.', options: [['I see you, Seraph', 'duel'], ['Overwatch, I need support', 'support']] },
  },
  support: { title: 'Seraph', lines: [[OW, 'Shore batteries re-armed your rails and patched you up. Seraph has brought friends.']], heal: true, spawn: [['ace', 1], ['bandit', 3]], next: 'end' },
  duel: { title: 'Duel with Seraph', lines: [[SE, 'Good. No one else. Just the sky.']], noWing: true, spawn: [['ace', 1]], next: 'end' },
  together: { title: 'Seraph', lines: [[SE, 'Together, then. I did not come alone either.'], [JU, 'On your wing, Kestrel.']], wing: true, spawn: [['ace', 1], ['bandit', 3]], next: 'end' },
};
export function ending(s) {
  if (s.city >= 100) return ['The bay holds', 'Not one bomb fell on the city. Overwatch is reading your callsign over the open channel.'];
  if (s.city >= 60) return ['Hard-won sky', 'Smoke is still rising over downtown, but the bridges stand and the raid is broken.'];
  return ['At a cost', 'The raid is over. Half the city is dark tonight, and everyone knows how close it was.'];
}
