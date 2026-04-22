import path from 'path';
import { estimateTokens } from './tokenizer.js';

export function formatOutput(files, contents, format, options = {}) {
  switch (format) {
    case 'xml': return formatXml(files, contents, options);
    case 'markdown': return formatMarkdown(files, contents, options);
    case 'json': return formatJson(files, contents, options);
    case 'blocks': return formatBlocks(files, contents, options);
    case 'flat':
    default: return formatFlat(files, contents, options);
  }
}

function formatXml(files, contents, options) {
  const { projectName = 'project' } = options;
  let out = `<?xml version="1.0" encoding="UTF-8"?>\n<repository name="${escapeXml(projectName)}">\n`;
  out += '  <metadata>\n';
  out += `    <total_files>${files.length}</total_files>\n`;
  out += `    <total_tokens>${files.reduce((sum, f) => sum + estimateTokens(contents.get(f) || ''), 0)}</total_tokens>\n`;
  out += '  </metadata>\n\n';
  out += '  <tree>\n';
  for (const f of files) {
    out += `    <file path="${escapeXml(f)}" tokens="${estimateTokens(contents.get(f) || '')}"/>\n`;
  }
  out += '  </tree>\n\n';
  out += '  <files>\n';
  for (const f of files) {
    const content = contents.get(f) || '';
    const ext = path.extname(f).slice(1);
    out += `    <file path="${escapeXml(f)}" tokens="${estimateTokens(content)}" language="${escapeXml(ext)}">\n`;
    out += '<![CDATA[\n';
    out += content;
    out += '\n]]>\n';
    out += '    </file>\n';
  }
  out += '  </files>\n';
  out += '</repository>\n';
  return out;
}

function formatMarkdown(files, contents, options) {
  const { projectName = 'project' } = options;
  let out = `# ${projectName}\n\n## File Tree\n\n| File | Tokens |\n|------|--------|\n`;
  for (const f of files) {
    out += `| \`${f}\` | ${estimateTokens(contents.get(f) || '').toLocaleString()} |\n`;
  }
  out += `\n## Files\n\n`;
  for (const f of files) {
    const ext = f.split('.').pop() || '';
    const content = contents.get(f) || '';
    out += `### \`${f}\`\n\n`;
    out += `\`\`\`${ext}\n${content}\n\`\`\`\n\n`;
  }
  return out;
}

function formatJson(files, contents, options) {
  const obj = {
    project: options.projectName || 'project',
    generatedAt: new Date().toISOString(),
    files: files.map(f => ({
      path: f,
      tokens: estimateTokens(contents.get(f) || ''),
      content: contents.get(f) || ''
    }))
  };
  return JSON.stringify(obj, null, 2);
}

function formatBlocks(files, contents, options) {
  let out = `=== PROJECT: ${options.projectName || 'project'} ===\n\n`;
  for (const f of files) {
    const content = contents.get(f) || '';
    out += `<<<FILE:${f}>>>\n${content}\n<<<ENDFILE>>>\n\n`;
  }
  return out;
}

function formatFlat(files, contents, options) {
  let out = '';
  for (const f of files) {
    const content = contents.get(f) || '';
    out += `./${f}\n`;
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      out += `${i + 1} ${lines[i]}\n`;
    }
    out += '\n';
  }
  return out;
}

function escapeXml(str) {
  return str.replace(/[<>&'"]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','"':'&quot;'}[c]));
}
