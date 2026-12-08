// Each time's small palette: material key → [colour, kit options]. The kit turns each into a material of the
// current look (lit and faceted for the past's golden hour, flat cel with an ink line for the future's day).

export const PALETTES = {
  past: {
    wall: ['#fbf2e4'], wallB: ['#f6e6cc'],                   // whitewash, two days' worth of it
    stone: ['#c9b49c'], stoneB: ['#a99683'],                 // the base course, quoins, steps, foundations
    tile: ['#e2714c'], tileB: ['#c95c40'], ridge: ['#b24f3a'],
    wood: ['#8a5a44'], woodL: ['#c99a6a'], woodD: ['#5e3b2e'],
    acc0: ['#3d7cc0'], acc1: ['#3a9e7c'], acc2: ['#e3a63a'], acc3: ['#c65a4e'],   // shutters and painted surrounds
    glass: ['#34405a', { rough: 0.3, glass: true }],
    iron: ['#3a3540'],
    lamp: ['#ffd27a', { emissive: '#ffb84a' }],
    rope: ['#d9bd86'], buoy: ['#ff6a3d'],
    leaf: ['#5fbf6a'], flower: ['#ff7aa0'], pot: ['#d9774f'],
    // Inside: limewash, a wooden floor, a paler ceiling, and the light through the panes.
    shell: ['#2c2433'],
    plaster: ['#faf1e4', { emissive: '#b49d80' }], floorP: ['#a97b52', { emissive: '#4a3220' }], ceilP: ['#f7ecdb', { emissive: '#76644e' }], glassIn: ['#fff0c8', { emissive: '#ffe2a0' }],
  },
  future: {
    wall: ['#fbfaf6'], slab: ['#e9edf3'], plinth: ['#cfd5e0'],
    acc0: ['#8fe3c4'], acc1: ['#ffc09c'], acc2: ['#c3b6ff'], acc3: ['#ffe08a'],   // one per building
    pale0: ['#cdf1e1'], pale1: ['#ffdecb'], pale2: ['#ddd6ff'], pale3: ['#ffefbd'],   // a body tinted by its accent
    frame: ['#f4f7fb'], metal: ['#b9c2d0'],
    glass: ['#8fd3ee', { glass: true, rough: 0.15 }], glassHi: ['#e6fbff', { flat: true }],
    panel: ['#3d5bd3', { rough: 0.3 }], deck: ['#e8c49a'],
    grass: ['#7fe08a'], leafA: ['#ff8fb8'], leafB: ['#6fdba0'], leafC: ['#ffd36b'], trunk: ['#b0704a'],
    lamp: ['#fff3c0', { emissive: '#fff0b0' }],
    shell: ['#3a4a66'],
    inner: ['#f6f7fb', { emissive: '#5c6170' }], floorF: ['#e8d6bd', { emissive: '#5a4c3a' }], ceilF: ['#ffffff', { emissive: '#62666e' }], glassIn: ['#e4f8ff', { emissive: '#d8f4ff' }],
  },
};
