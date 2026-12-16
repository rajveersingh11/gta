import nextEnv from '@next/env';
import { validateProductionEnvironment } from './production-env.mjs';

const { loadEnvConfig } = nextEnv;
loadEnvConfig(process.cwd(), false);

const issues = validateProductionEnvironment(process.env);
if (issues.length > 0) {
  console.error('Production environment validation failed:');
  for (const issue of issues) console.error(`- ${issue}`);
  process.exitCode = 1;
} else {
  console.log('Production environment validation passed.');
}
