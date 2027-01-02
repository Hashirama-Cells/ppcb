// The rigid body engine. Await initPhysics() once before the first createSim().
import * as R from '../../vendor/rapier/rapier.mjs';
let ready = null;
export const initPhysics = () => (ready ??= R.init());
export { R };
