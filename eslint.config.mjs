import { globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

const config = [
  globalIgnores(['.next/**', '.next-prod/**', 'node_modules/**', 'outputs/**', 'work/**']),
  ...nextVitals,
  ...nextTypescript,
];

export default config;
