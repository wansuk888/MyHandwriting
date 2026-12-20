export function createRequire(_url?: string): (moduleId: string) => never {
  return (moduleId: string): never => {
    throw new Error(
      "Node.js module loading is not available in the browser: " + moduleId,
    );
  };
}
