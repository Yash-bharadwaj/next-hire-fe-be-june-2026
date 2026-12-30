import { useEffect, useRef, useState } from "react";
import { Home, Menu } from "lucide-react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { SearchInput } from "@/components/shared/SearchInput";
import { DocsMenu } from "@/components/docs/DocsMenu";
import { DocsResults } from "@/components/docs/DocsResults";
import { DocsStep } from "@/components/docs/DocsStep";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { DOCS_PATH, NEEDS, PARTS } from "@/config/docs";
import { useCurrentSection } from "@/hooks/useCurrentSection";

const HOME_PATH = "/dashboard";
const STEP_IDS = PARTS.flatMap(({ steps }) => steps.map(({ id }) => id));

/** How to try out the app, in pictures. For everyone who has signed in. */
const Docs = () => {
  const { pathname, hash, key } = useLocation();
  const [params, setParams] = useSearchParams();
  const typed = params.get("q") ?? "";
  const search = typed.trim();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const current = useCurrentSection(STEP_IDS, pathname === DOCS_PATH && !search);
  const menu = useRef<HTMLElement>(null);

  useEffect(() => {
    // The page comes later than its address, so the browser doesn't find the place of a link by itself.
    const place = document.getElementById(hash.slice(1));
    if (place) place.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [hash, key, search]);

  useEffect(() => {
    // The menu is longer than the window, and follows the page.
    menu.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
  }, [current]);

  // It was under /testing before, and the settings had a page of their own.
  if (pathname !== DOCS_PATH) {
    const place = hash || (pathname.endsWith("/settings") ? "#departments" : "");
    return <Navigate to={{ pathname: DOCS_PATH, hash: place }} replace />;
  }

  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-30 flex h-16 items-center gap-4 border-b bg-white px-4 lg:px-6">
        <Sheet open={isMenuOpen} onOpenChange={setIsMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="All Steps" className="lg:hidden">
              <Menu />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="overflow-y-auto">
            <SheetTitle className="pb-4">All Steps</SheetTitle>
            <DocsMenu current={current} onChoose={() => setIsMenuOpen(false)} />
          </SheetContent>
        </Sheet>
        <div className="hidden shrink-0 sm:block lg:w-72">
          <Link to={HOME_PATH} aria-label="Home" className="inline-block">
            <BrandLogo />
          </Link>
        </div>
        <SearchInput
          value={typed}
          onChange={(value) => setParams(value.trim() ? { q: value } : {}, { replace: true })}
          placeholder="Search the docs..."
          delay={150}
          className="min-w-0 max-w-xl flex-1"
        />
        <Button asChild variant="outline" className="ml-auto">
          <Link to={HOME_PATH}>
            <Home />
            Home
          </Link>
        </Button>
      </header>

      <div className="lg:grid lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside
          ref={menu}
          className="sticky top-16 hidden h-[calc(100vh-4rem)] overflow-y-auto border-r px-3 py-6 lg:block"
        >
          <DocsMenu current={current} />
        </aside>

        <main className="min-w-0 px-4 py-10 lg:px-10">
          {search ? (
            <DocsResults search={search} />
          ) : (
            <article className="space-y-16">
              <header className="space-y-6">
                <div className="space-y-3">
                  <h1 className="text-3xl font-semibold tracking-tight text-foreground">How to Test The Next Hire</h1>
                  <p className="max-w-3xl leading-7 text-muted-foreground">
                    Start with Your First Hire and go from top to bottom. It takes about 30 minutes. Everything after it
                    can be done in any order. The red numbers in the pictures show where to click.
                  </p>
                </div>
                <dl className="grid gap-x-8 gap-y-4 border-y py-5 text-sm sm:grid-cols-3">
                  {NEEDS.map(({ title, text }) => (
                    <div key={title}>
                      <dt className="font-medium text-foreground">{title}</dt>
                      <dd className="text-muted-foreground">{text}</dd>
                    </div>
                  ))}
                </dl>
              </header>
              {PARTS.map(({ title, isInOrder, steps }) => (
                <div key={title}>
                  <p className="mb-8 border-b pb-3 text-sm font-semibold text-green-700">{title}</p>
                  <div className="space-y-16">
                    {steps.map((step, index) => (
                      <DocsStep key={step.id} step={step} number={isInOrder ? index + 1 : undefined} />
                    ))}
                  </div>
                </div>
              ))}
            </article>
          )}
        </main>
      </div>
    </div>
  );
};

export default Docs;
