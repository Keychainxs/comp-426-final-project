/**
 * The root layout is the top-level component wrapping all pages
 * in the application. It replaces `_app.tsx` and `_document.tsx`
 * from the Pages Router.
 *
 * @author Kishan <kiv@unc.edu>
 * @license MIT
 */

import type { Metadata } from "next";
import { ThemeProvider } from "@/components/theme/theme-provider";
import Header from "@/components/header";
import { ScrollArea } from "@/components/ui/scroll-area";
import { TRPCReactProvider } from "@/utils/trpc/provider";
import { APP_NAME } from "@/utils/config";
import { loadProfileName } from "@/server/db/profiles";
import { getSignedInUser } from "@/utils/supabase/auth";
import "@/styles/globals.css";

export const metadata: Metadata = {
  // Pages set their own title, shown as "Settings · Household Chores".
  title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await getSignedInUser();
  const profileName = user ? await loadProfileName(user.id) : null;

  return (
    // `suppressHydrationWarning` is required by `next-themes`, which updates
    // the `class` attribute on <html> before React hydrates.
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          <TRPCReactProvider>
            {/* The header is then shown above all pages. */}
            <div className="flex h-screen flex-col px-4">
              <Header signedIn={Boolean(user)} profileName={profileName} />
              <ScrollArea className="flex flex-1 flex-col">
                {children}
              </ScrollArea>
            </div>
          </TRPCReactProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
