#!/usr/bin/env node
// One line of numbers from a harness run folder: node harness/metrics.mjs out/<run>/
// (the same numbers the Test prompts page and harness/suite.mjs store; js/run-metrics.js)
import { metricsFromRun } from './suite.mjs';

console.log( JSON.stringify( metricsFromRun( process.argv[ 2 ] ) ) );
