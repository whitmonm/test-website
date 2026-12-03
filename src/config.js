// Everything you are likely to personalise lives in this file.
export const SITE = {
  brand: 'IRONSAND',
  // Shown publicly in the Contact section and used by the contact form.
  email: 'officialtestting@proton.me',
};

// Fictional concept trucks. Replace names, copy and numbers with real ones when you have them.
export const TRUCKS = [
  {
    id: 'havoc', name: 'HAVOC', number: '27',
    livery: { base: '#d8430b', accent: '#ffb000', dark: '#121214', number: '27', name: 'HAVOC' },
    tagline: 'The one that never lifts.',
    copy: 'All-wheel drive, big-block torque and enough suspension to swallow a washout whole. Havoc is built for the fastest line, not the smoothest.',
    specs: { power: 1100, torque: 980, travelF: 26, travelR: 34, speed: 142, weight: 6300 },
  },
  {
    id: 'cinder', name: 'CINDER', number: '08',
    livery: { base: '#c9cdd2', accent: '#f04a0a', dark: '#17181b', number: '08', name: 'CINDER', rim: 0x2a2b2e },
    tagline: 'Light, sharp, impossible to shake.',
    copy: 'A rear-drive chassis stripped to what matters. Cinder gives up a little power and takes it all back in the silt, the switchbacks and the last hundred miles.',
    specs: { power: 925, torque: 810, travelF: 25, travelR: 32, speed: 136, weight: 5700 },
  },
  {
    id: 'nightfall', name: 'NIGHTFALL', number: '61',
    livery: { base: '#17191d', accent: '#ff5a0a', dark: '#050506', number: '61', name: 'NIGHTFALL', rim: 0xd0561a },
    tagline: 'Made for the miles after dark.',
    copy: 'Endurance gearing, long-range fuel and a wall of light up front. Nightfall is the truck you want when the sun drops and the course disappears.',
    specs: { power: 1000, torque: 900, travelF: 26, travelR: 36, speed: 138, weight: 6100 },
  },
];

export const SPECS = [
  { key: 'power', label: 'Power', unit: 'hp', max: 1200 },
  { key: 'torque', label: 'Torque', unit: 'lb-ft', max: 1100 },
  { key: 'travelF', label: 'Front travel', unit: 'in', max: 38 },
  { key: 'travelR', label: 'Rear travel', unit: 'in', max: 38 },
  { key: 'speed', label: 'Top speed', unit: 'mph', max: 160 },
  { key: 'weight', label: 'Race weight', unit: 'lb', max: 7000 },
];

export const GALLERY = [
  { src: '/gallery/01.webp', title: 'Full send', alt: 'Two trophy trucks in mid-air in front of a huge desert explosion' },
  { src: '/gallery/02.webp', title: 'Nose high', alt: 'Close view of an orange trophy truck in the air with its suspension hanging' },
  { src: '/gallery/03.webp', title: 'Second in line', alt: 'A silver trophy truck flying past a wall of fire' },
  { src: '/gallery/04.webp', title: 'Under the belly', alt: 'Low view looking up at a trophy truck passing overhead' },
  { src: '/gallery/05.webp', title: 'Ground zero', alt: 'A fireball and streamers of burning debris above the desert floor' },
  { src: '/gallery/06.webp', title: 'After the blast', alt: 'Black smoke rolling over the desert as two trucks fly clear' },
];
