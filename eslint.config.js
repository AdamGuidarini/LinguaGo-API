import { defineConfig } from "eslint/config";
import stylistic from '@stylistic/eslint-plugin'
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';

export default defineConfig({
    files: ["**/*.ts"],
    extends: [
        eslint.configs.recommended,
        tseslint.configs.strict,
        tseslint.configs.stylistic,
    ],
    plugins: {
        '@stylistic': stylistic
    },
    rules: {
        // if/else/for/while/do-while always require curly braces
        'curly': ['error', 'all'],
        // a return statement is always preceded by a blank line (unless it is
        // the first statement of a block, which the rule ignores)
        '@stylistic/padding-line-between-statements': [
            'error',
            { blankLine: 'always', prev: '*', next: 'return' }
        ],
        '@stylistic/quotes': ['error', 'single'],
        '@stylistic/semi': ['error', 'always'],
        '@stylistic/object-curly-spacing': ['error', 'always'],
        '@stylistic/array-bracket-newline': ['error', { 'multiline': true }],
        '@stylistic/curly-newline': [
            'error',
            {
                IfStatementConsequent: 'always',
                IfStatementAlternative: 'always',
                ForStatement: 'always',
                ForInStatement: 'always',
                WhileStatement: 'always',
                DoWhileStatement: 'always',
                SwitchStatement: 'always',
                SwitchCase: 'always',
                TryStatementBlock: 'always',
                TryStatementHandler: 'always',
                TryStatementFinalizer: 'always',
                BlockStatement: 'always',
                ArrowFunctionExpression: 'always',
                FunctionDeclaration: 'always',
                FunctionExpression: { minElements: 1, consistent: true },
                Property: { 'multiline': true },
                ClassBody: 'always',
                StaticBlock: 'always',
                WithStatement: 'always',
                TSModuleBlock: 'always',
            }
        ]
    }
});
