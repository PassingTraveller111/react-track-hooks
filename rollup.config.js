import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import typescript from '@rollup/plugin-typescript';
import dts from 'rollup-plugin-dts';

function bundle(input, name, esm) {
    return {
        input,
        output: [
            { file: 'dist/' + name + '.cjs.js', format: 'cjs', sourcemap: true },
            { file: 'dist/' + esm, format: 'es', sourcemap: true },
        ],
        plugins: [resolve(), commonjs(), typescript({ tsconfig: './tsconfig.json' })],
        external: ['react', 'react-dom'],
    };
}

function types(input, file) {
    return { input, output: [{ file, format: 'es' }], plugins: [dts()] };
}

// 各入口独立打包，非 React 使用者不会间接加载 React。
export default [
    bundle('src/index.ts', 'index', 'index.esm.js'),
    bundle('src/core/index.ts', 'core', 'core.mjs'),
    bundle('src/browser/index.ts', 'browser', 'browser.mjs'),
    bundle('src/browser/declarative/index.ts', 'declarative', 'declarative.mjs'),
    types('dist/browser/declarative/index.d.ts', 'dist/declarative.d.ts'),
    types('dist/index.d.ts', 'dist/index.d.ts'),
    types('dist/core/index.d.ts', 'dist/core.d.ts'),
    types('dist/browser/index.d.ts', 'dist/browser.d.ts'),
];
