import { spawn } from 'child_process';
import dotenv from 'dotenv';

dotenv.config();

console.log('🧪 Testing OpenCode with zen model (opencode/grok-code)...\n');

const model = 'opencode/grok-code';  // Free zen model
const prompt = "what's today's date";

const args = ['run', '--model', model, '--format', 'default', prompt];

console.log(`Command: opencode ${args.join(' ')}`);
console.log('Starting...\n');

const proc = spawn('opencode', args, {
  cwd: process.cwd(),
  stdio: ['pipe', 'pipe', 'pipe'],
  shell: false,
});

let stdout = '';
let stderr = '';

proc.stdout.on('data', (data) => {
  const output = data.toString();
  stdout += output;
  process.stdout.write(output);
});

proc.stderr.on('data', (data) => {
  const output = data.toString();
  stderr += output;
  process.stderr.write(`[stderr] ${output}`);
});

proc.on('close', (code) => {
  console.log(`\n\n✅ Process exited with code: ${code}`);

  if (code === 0) {
    console.log('\n✅ SUCCESS! OpenCode zen model works!');
    console.log(`\nFull output (${stdout.length} chars):`);
    console.log(stdout);
    process.exit(0);
  } else {
    console.log('\n❌ FAILED');
    console.log(`stderr: ${stderr}`);
    process.exit(1);
  }
});

proc.on('error', (error) => {
  console.error('\n❌ Failed:', error.message);
  process.exit(1);
});

// Timeout after 45 seconds
setTimeout(() => {
  proc.kill();
  console.log('\n⏱️  Timeout - killing process');
  process.exit(1);
}, 45000);
