"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";

export function ThemeProvider({
  children,
  scriptProps,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  // Keep the pre-paint script executable in the server HTML. React can mount
  // it as an inert data block on the client without treating it as a script.
  const themeScriptProps =
    typeof window === "undefined"
      ? scriptProps
      : { ...scriptProps, type: "application/json" };

  return (
    <NextThemesProvider {...props} scriptProps={themeScriptProps}>
      {children}
    </NextThemesProvider>
  );
}
