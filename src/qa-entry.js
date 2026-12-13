import worker from './index.js';
import {createQA} from './qa-core.js';
export default createQA(worker,async p=>(await import('bcryptjs')).default.hashSync(p,10));
