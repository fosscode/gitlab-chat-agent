import { spawn } from 'child_process';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Simple test to verify we can shell out to opencode
 */
async function testOpenCode() {
  console.log('🧪 Testing OpenCode shell execution...\n');

  const model = process.env.OPENCODE_MODEL || 'xai/grok-code-fast-1';
  const prompt = "what's today's date";

  const args = ['run', '--model', model, prompt];

  console.log(`Command: opencode ${args.join(' ')}`);
  console.log(`Working directory: ${process.cwd()}\n`);
  console.log('Starting opencode...\n');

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
      process.stdout.write(`[stdout] ${output}`);
    });

    proc.stderr.on('data', (data) => {
      const output = data.toString();
      stderr += output;
      process.stderr.write(`[stderr] ${output}`);
    });

    proc.on('close', (code) => {
      console.log(`\n\n✅ Process exited with code: ${code}`);
      console.log(`\n📊 Full stdout (${stdout.length} chars):\n${stdout}`);

      if (stderr) {
        console.log(`\n⚠️  stderr (${stderr.length} chars):\n${stderr}`);
      }

      if (code === 0) {
        console.log('\n✅ Test PASSED - OpenCode executed successfully!');
        resolve({ success: true, stdout, stderr });
      } else {
        console.log('\n❌ Test FAILED - OpenCode exited with error');
        reject(new Error(`OpenCode exited with code ${code}\n${stderr}`));
      }
    });

    proc.on('error', (error) => {
      console.error('\n❌ Failed to start opencode:', error.message);
      console.error('\nMake sure opencode is installed:');
      console.error('  npm i -g opencode-ai@latest');
      console.error('  OR brew install sst/tap/opencode');
      reject(error);
    });

    // Timeout after 60 seconds
    setTimeout(() => {
      proc.kill();
      reject(new Error('Test timed out after 60 seconds'));
    }, 60000);
  });
}

// Run the test
testOpenCode()
  .then(() => {
    console.log('\n🎉 All tests passed!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n💥 Test failed:', error.message);
    process.exit(1);
  });
