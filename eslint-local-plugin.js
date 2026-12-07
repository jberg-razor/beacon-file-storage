// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

const LOG_METHODS = new Set(['trace', 'debug', 'info', 'warn', 'error', 'fatal']);
const LOGGER_NAME = /^(logger|log)$/i;

/** `logger.info`, `log.warn`, `this.logger.error`, `ctx.logger.debug`. */
function isLoggerCall(callee) {
  if (callee.type !== 'MemberExpression' || callee.computed) return false;
  if (callee.property.type !== 'Identifier' || !LOG_METHODS.has(callee.property.name)) return false;
  const target = callee.object;
  if (target.type === 'Identifier') return LOGGER_NAME.test(target.name);
  return (
    target.type === 'MemberExpression' &&
    !target.computed &&
    target.property.type === 'Identifier' &&
    LOGGER_NAME.test(target.property.name)
  );
}

function isCustomerDataCall(node) {
  return (
    node.type === 'CallExpression' &&
    node.callee.type === 'Identifier' &&
    node.callee.name === 'customerData'
  );
}

/** @type {import('eslint').ESLint.Plugin} */
export const localPlugin = {
  rules: {
    'no-interpolated-log-message': {
      meta: {
        type: 'suggestion',
        docs: {
          description:
            'Keep values out of log message templates: log them as fields, or wrap customer data in customerData(...).',
        },
        messages: {
          interpolated:
            'Log this value as a field, or wrap it in customerData(...) if it can hold customer data.',
        },
        schema: [],
      },
      create(context) {
        return {
          CallExpression(node) {
            if (!isLoggerCall(node.callee)) return;
            for (const arg of node.arguments) {
              if (arg.type !== 'TemplateLiteral') continue;
              const unwrapped = arg.expressions.find((expr) => !isCustomerDataCall(expr));
              if (unwrapped) {
                context.report({ node: unwrapped, messageId: 'interpolated' });
              }
            }
          },
        };
      },
    },

    'no-inline-type-import': {
      meta: {
        type: 'suggestion',
        fixable: 'code',
        docs: { description: 'Require separate `import type` statements instead of inline `type` modifiers inside import braces.' },
        messages: { noInlineType: 'Use a separate `import type` statement instead of an inline `type` modifier.' },
        schema: [],
      },
      create(context) {
        function formatSpecifier(s) {
          if (s.type === 'ImportDefaultSpecifier') return s.local.name;
          if (s.type === 'ImportNamespaceSpecifier') return `* as ${s.local.name}`;
          const imported = s.imported.type === 'Identifier' ? s.imported.name : s.imported.value;
          const local = s.local.name;
          return imported !== local ? `${imported} as ${local}` : local;
        }

        return {
          ImportDeclaration(node) {
            const typeSpecifiers = node.specifiers.filter(
              (s) => s.type === 'ImportSpecifier' && s.importKind === 'type',
            );
            if (typeSpecifiers.length === 0) return;

            context.report({
              node: typeSpecifiers[0],
              messageId: 'noInlineType',
              fix(fixer) {
                const sourceCode = context.sourceCode ?? context.getSourceCode();
                const srcText = sourceCode.getText(node.source);
                const valueSpecifiers = node.specifiers.filter(
                  (s) => s.type !== 'ImportSpecifier' || s.importKind !== 'type',
                );

                const statements = [];
                const typeNames = typeSpecifiers.map(formatSpecifier).join(', ');
                statements.push(`import type { ${typeNames} } from ${srcText};`);

                if (valueSpecifiers.length > 0) {
                  const defaults = valueSpecifiers.filter((s) => s.type === 'ImportDefaultSpecifier');
                  const namespaces = valueSpecifiers.filter((s) => s.type === 'ImportNamespaceSpecifier');
                  const named = valueSpecifiers.filter((s) => s.type === 'ImportSpecifier');
                  const parts = [
                    ...defaults.map(formatSpecifier),
                    ...namespaces.map(formatSpecifier),
                    ...(named.length > 0 ? [`{ ${named.map(formatSpecifier).join(', ')} }`] : []),
                  ];
                  statements.push(`import ${parts.join(', ')} from ${srcText};`);
                }

                // Include trailing semicolon in replacement range if present
                const lastToken = sourceCode.getLastToken(node);
                const end = lastToken?.value === ';' ? lastToken.range[1] : node.range[1];
                return fixer.replaceTextRange([node.range[0], end], statements.join('\n'));
              },
            });
          },
        };
      },
    },
  },
};
