import { spawn } from 'child_process';

/**
 * Simpler test - use default model from config
 */
async function testOpenCode() {
  console.log('🧪 Testing OpenCode with default model...\n');

  // Try without --model flag to use default from config (xai/grok3)
  const args = ['run', "what's the date today"];

  console.log(`Command: opencode ${args.join(' ')}`);
  console.log('Starting opencode (max 30 seconds)...\n');

  return new Promise((resolve, reject) => {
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
        console.log('\n✅ SUCCESS! OpenCode works!');
        console.log(`\nOutput: ${stdout}`);
        resolve({ success: true, stdout, stderr });
      } else {
        console.log('\n❌ FAILED');
        console.log(`stderr: ${stderr}`);
        reject(new Error(`Exit code ${code}`));
      }
    });

    proc.on('error', (error) => {
      console.error('\n❌ Failed to start:', error.message);
      reject(error);
    });

    // Shorter timeout
    setTimeout(() => {
      proc.kill();
      console.log('\n⏱️  Timeout after 30 seconds');
      reject(new Error('Timeout'));
    }, 30000);
  });
}

testOpenCode()
  .then(() => process.exit(0))
  .catch(() => process.exit(1));
