import { spawn } from 'child_process';

console.log('🧪 Testing with --format json...\n');

const command = `opencode run --model opencode/grok-code --format json "what is the date"`;

console.log(`Command: ${command}\n`);

const proc = spawn(command, [], {
  cwd: process.cwd(),
  stdio: ['pipe', 'pipe', 'pipe'],
  shell: true,
});

let stdout = '';
let stderr = '';

proc.stdout.on('data', (data) => {
  const output = data.toString();
  stdout += output;
  process.stdout.write(`[STDOUT] ${output}`);
});

proc.stderr.on('data', (data) => {
  const output = data.toString();
  stderr += output;
  process.stderr.write(`[STDERR] ${output}`);
});

proc.on('close', (code) => {
  console.log(`\n\n✅ Exited: ${code}`);
  if (stdout) console.log(`\nGot ${stdout.length} chars of output!`);
  process.exit(code === 0 ? 0 : 1);
});

proc.on('error', (error) => {
  console.error('\n❌ Error:', error.message);
  process.exit(1);
});

setTimeout(() => {
  console.log('\n⏱️  Timeout - killing');
  proc.kill();
  process.exit(1);
}, 20000);
