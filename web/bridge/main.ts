#!/usr/bin/env node
/** The released program: the bridge on its fixed ports, with its own times. */
import { AGENT_PORTS } from '../src/agent/wire/protocol.ts';
import { startBridge } from './start.ts';

startBridge({ ports: AGENT_PORTS });
