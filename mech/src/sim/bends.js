// The only place where truth is bent for fun. Every entry says which truth.
export const BENDS = {
  daze: 2.0,              // s on the ground before the legs push again. Truth: they could start sooner
  getUp: 1.5,             // couple that rolls a fallen machine up, in weights x half stance. Truth: no motor is this strong
  getUpMore: .5,          // ... plus this much per second after 4 s, so nobody stays down
  toughGun: 450e3,        // J until a gun comes off. Truth: real steel takes far more
  toughLeg: 450e3,        // J until a shin comes off
  legPerSlug: 300e3,      // J, the most one slug does to a leg
  toughRadiator: 500e3,   // J in through the rear
  toughBolts: 1.3e6,      // J per metre of edge until the bolts round a plate give. All plates hang on the same bolts, thick or thin
  core: { stilt: 3.6e6, crab: 2.25e6, slab: 1.45e6 },   // J inside until the machine is a wreck. The more plate a hull carries, the less room is left for the core's own shell
  passThrough: { breaker: .345e6, needle: .132e6, spray: .0655e6, mortar: .18e6 }, // J, the most one slug (or shell) leaves inside through front, side, rear or hip. Belly and roof: no limit for a slug.
                          // Truth: all of it stays inside. This keeps single hits low and a fallen machine in danger
  blastInside: 8,         // times the joules a blast leaves inside through belly, roof or bare skin. Truth: 1. With the limit of passThrough a near and a not so near shell come out alike
  behindWall: .3,         // share of a blast that comes round a wall. Truth: it depends on how far the way round is
  stump: 12e3,            // N a cracked leg still carries, so nobody is stuck
  shallow: .5,            // share of the water shock left in a shallow basin
  firstFoeCore: .05e6,    // J, the very first foe of a new player, once he has fallen for the first time: any hit while he lies there counts in full and ends him, plate or no plate. Until then he has a whole core and keeps his gun and legs
  friendly: true,         // friends shove friends but do no damage
  fresh: 1.0,             // s without damage after a return
  looseSpeed: 30,         // m/s, the most a hit gives a loose body. Truth: a 110 kg slug would make a crate a slug
  radiatorBlast: 740,     // Pa s behind a machine that tear its radiator
  noRadiator: .3,         // share of the cooling that is left without radiator
};
export const bendsWith = (over = {}) => ({ ...BENDS, ...over, core: { ...BENDS.core, ...over.core }, passThrough: { ...BENDS.passThrough, ...over.passThrough } });
