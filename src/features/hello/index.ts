// PLAN §2: `@/features/hello` exports HelloWorld (R1, /hello) and HelloStyles (R2, /styles). Both render outside the
// shell and are loaded lazily by the router.
export { HelloWorld } from './HelloWorld'
export { HelloStyles } from './HelloStyles'
