import { spawn } from 'child_process';

console.log('🧪 Testing with shell: true...\n');

// Try with shell: true to see if that helps with buffering
const command = `opencode run --model opencode/grok-code "what is today's date"`;

console.log(`Command: ${command}\n`);

const proc = spawn(command, [], {
  cwd: process.cwd(),
  stdio: ['pipe', 'pipe', 'pipe'],
  shell: true,  // Use shell to get TTY-like behavior
});

let stdout = '';
let stderr = '';

proc.stdout.on('data', (data) => {
  const output = data.toString();
  stdout += output;
  process.stdout.write(`[OUT] ${output}`);
});

proc.stderr.on('data', (data) => {
  const output = data.toString();
  stderr += output;
  process.stderr.write(`[ERR] ${output}`);
});

proc.on('close', (code) => {
  console.log(`\n\n✅ Exited with code: ${code}`);

  if (stdout) {
    console.log(`\nCapture stdout (${stdout.length} chars):\n${stdout}`);
  }
  if (stderr) {
    console.log(`\nCaptured stderr (${stderr.length} chars):\n${stderr}`);
  }

  process.exit(code === 0 ? 0 : 1);
});

proc.on('error', (error) => {
  console.error('\n❌ Error:', error.message);
  process.exit(1);
});

setTimeout(() => {
  console.log('\n⏱️  Timeout after 30s');
  proc.kill();
  process.exit(1);
}, 30000);
