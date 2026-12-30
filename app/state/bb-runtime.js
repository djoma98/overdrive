import * as Core from '@ps5-react/core';
import {stateDir} from './state-dir.js';
import {createSync} from './bb-sync.js';
import {bundledHash} from './bb-build.js';
export const bbSync=createSync(Core.FileSystem,Core.Http,Core.Downloads,Core.Archives,stateDir(),Core.Platform.isHeadless,bundledHash);
