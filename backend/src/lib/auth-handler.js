import { toNodeHandler } from 'better-auth/node'

import { auth } from '../lib/auth-config.js'

export const authHandler = toNodeHandler(auth)