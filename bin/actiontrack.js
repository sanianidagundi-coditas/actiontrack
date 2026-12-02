#!/usr/bin/env node
import { run } from "../src/cli/index.js";

const code = await run(process.argv);
if (code !== null) process.exitCode = code;
