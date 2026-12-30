// PDF.js uses these URLs only for Node's optional canvas dependencies.
// Avoid serializing the developer's absolute file URL into the browser chunk.
module.exports = function pdfRuntimePath(source) {
  return source.replaceAll('createRequire(import.meta.url)', 'createRequire(process.cwd() + "/package.json")');
};
