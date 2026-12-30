import { useEffect, useRef, useState } from "react";
import { ExternalLink, Menu } from "lucide-react";
import { Navigate, useLocation, useSearchParams } from "react-router-dom";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { SearchInput } from "@/components/shared/SearchInput";
import { GuideMenu } from "@/components/testing/GuideMenu";
import { GuideResults } from "@/components/testing/GuideResults";
import { GuideStep } from "@/components/testing/GuideStep";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { NEEDS, PARTS } from "@/config/testingGuide";
import { useCurrentSection } from "@/hooks/useCurrentSection";

const PATH = "/testing";
const STEP_IDS = PARTS.flatMap(({ steps }) => steps.map(({ id }) => id));

/** How to try out the app, in pictures. For the people who test it: open to everyone with the link, without signing in. */
const TestingGuide = () => {
  const { pathname, hash, key } = useLocation();
  const [params, setParams] = useSearchParams();
  const typed = params.get("q") ?? "";
  const search = typed.trim();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const current = useCurrentSection(STEP_IDS, pathname === PATH && !search);
  const menu = useRef<HTMLElement>(null);

  useEffect(() => {
    // It is for those who get the link, not for search engines.
    const robots = Object.assign(document.createElement("meta"), { name: "robots", content: "noindex" });
    document.head.append(robots);
    return () => robots.remove();
  }, []);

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

  // The settings had a page of their own once.
  if (pathname !== PATH) return <Navigate to={{ pathname: PATH, hash: hash || "#departments" }} replace />;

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
            <GuideMenu current={current} onChoose={() => setIsMenuOpen(false)} />
          </SheetContent>
        </Sheet>
        <div className="hidden shrink-0 sm:block lg:w-72">
          <BrandLogo />
        </div>
        <SearchInput
          value={typed}
          onChange={(value) => setParams(value.trim() ? { q: value } : {}, { replace: true })}
          placeholder="Search the guide..."
          delay={150}
          className="min-w-0 max-w-xl flex-1"
        />
        <Button asChild variant="outline" className="ml-auto hidden sm:inline-flex">
          <a href="/auth/login" target="_blank" rel="noreferrer">
            <ExternalLink />
            Open the App
          </a>
        </Button>
      </header>

      <div className="lg:grid lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside
          ref={menu}
          className="sticky top-16 hidden h-[calc(100vh-4rem)] overflow-y-auto border-r px-3 py-6 lg:block"
        >
          <GuideMenu current={current} />
        </aside>

        <main className="min-w-0 px-4 py-10 lg:px-10">
          {search ? (
            <GuideResults search={search} />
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
                      <GuideStep key={step.id} step={step} number={isInOrder ? index + 1 : undefined} />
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

export default TestingGuide;
