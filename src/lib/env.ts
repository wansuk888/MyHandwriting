export type PublicEnvironment = Readonly<{
  appName: string;
}>;

export function parsePublicEnvironment(
  source: Record<string, string | undefined>,
): PublicEnvironment {
  const configuredName = source.NEXT_PUBLIC_APP_NAME?.trim();

  if (configuredName === "") {
    throw new Error("NEXT_PUBLIC_APP_NAME must not be empty.");
  }

  return Object.freeze({
    appName: configuredName ?? "MyHandwriting",
  });
}

export const publicEnvironment = parsePublicEnvironment({
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
});
