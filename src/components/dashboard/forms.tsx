import { useEffect, useState, useCallback, useRef } from "react";
import { useNavigate } from "react-router";
import FormCard from "./formcard";
import { databases, account } from "@/handlers/appwrite";
import { Query } from "appwrite";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";
import { useAuth } from "@/context/Auth";
import { toast } from "sonner"; // ✅ lightweight notifications

type Faculty = {
  facultyName: string;
  subject: string;
};

type DefaultRow = {
  Name: string;
  Type: string;
  Branch: string;
  Faculties: Faculty[];
  $id: string;
  createdAt: string;
};

const PAGE_SIZE = 12;

const FormsList = () => {
  const [forms, setForms] = useState<DefaultRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const cursorRef = useRef<string | null>(null);
  const hasMoreRef = useRef(true);
  const fetchingRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const { isAuth, setAuth } = useAuth();
  const navigate = useNavigate();

  /** 🔒 Verify user session */
  const verifyAuth = useCallback(async () => {
    try {
      const session = await account.get();
      if (!session?.$id) {
        setAuth("", "", "", false);
        navigate("/auth");
        toast.error("Session expired. Please log in again.");
        return false;
      }
      setAuth(session.$id, session.email, session.name, true);
      return true;
    } catch {
      setAuth("", "", "", false);
      navigate("/auth");
      toast.error("Authentication failed. Please log in.");
      return false;
    }
  }, [navigate, setAuth]);

  /** 🛡 Safe JSON parse helper */
  const safeParseJSON = (str: string | null, fallback: any) => {
    try {
      return str ? JSON.parse(str) : fallback;
    } catch {
      return fallback;
    }
  };

  /** 📄 Fetch one page of forms (cursor-based, newest first) */
  const fetchForms = useCallback(
    async (reset = false) => {
      if (fetchingRef.current) return;
      if (!reset && !hasMoreRef.current) return;
      fetchingRef.current = true;

      if (reset) {
        setLoading(true);
        cursorRef.current = null;
        hasMoreRef.current = true;
        setHasMore(true);
      } else {
        setLoadingMore(true);
      }

      try {
        const queries = [Query.orderDesc("$createdAt"), Query.limit(PAGE_SIZE)];
        if (cursorRef.current) queries.push(Query.cursorAfter(cursorRef.current));

        const res = await databases.listRows({
          databaseId: import.meta.env.VITE_DATABASE_ID,
          tableId: "forms",
          queries,
        });

        const page: DefaultRow[] = res.rows.map((row: any) => ({
          $id: row.$id,
          Name: row.Name || "Untitled",
          Type: row.Type || "N/A",
          Branch: row.Branch || "N/A",
          Faculties: safeParseJSON(row.Faculties, []),
          createdAt: row.$createdAt || "",
        }));

        if (res.rows.length > 0) {
          cursorRef.current = res.rows[res.rows.length - 1].$id;
        }
        const more = res.rows.length === PAGE_SIZE;
        hasMoreRef.current = more;
        setHasMore(more);

        setForms((prev) => {
          if (reset) return page;
          const seen = new Set(prev.map((f) => f.$id));
          return [...prev, ...page.filter((f) => !seen.has(f.$id))];
        });
      } catch (err) {
        console.error("❌ Error fetching forms:", err);
        toast.error("Failed to load forms. Please try again.");
        if (reset) setForms([]);
        // stop auto-retry loop; user can hit Refresh
        hasMoreRef.current = false;
        setHasMore(false);
      } finally {
        fetchingRef.current = false;
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [],
  );

  /** ⏳ Initial load + auth check */
  useEffect(() => {
    (async () => {
      const ok = await verifyAuth();
      if (ok) fetchForms(true);
    })();
  }, []);

  /** ♾ Infinite scroll: load next page when sentinel enters view */
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) fetchForms(false);
      },
      { rootMargin: "300px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [fetchForms, loading, forms.length, hasMore]);

  return (
    <div className="mt-4 w-full">
      {isAuth == false ? (
        <div className="flex justify-center items-center h-32">
          <p className="text-red-600 text-lg font-medium">
            Invalid access. Redirecting...
          </p>
        </div>
      ) : isAuth == null ? (
        <div className="flex justify-center items-center h-32">
          <p className="text- text-lg font-medium">
            Verifying session.., Please wait...
          </p>
        </div>
      ) : (
        <>
          {/* Header with Refresh Button */}
          <div className="flex justify-end items-center mb-4">
            <Button
              onClick={() => fetchForms(true)}
              size="sm"
              className="flex items-center gap-2"
              disabled={loading}
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
              {loading ? "Refreshing..." : "Refresh"}
            </Button>
          </div>

          {/* Loading Skeleton */}
          {loading ? (
            <div className="flex flex-wrap gap-6">
              {[...Array(3)].map((_, i) => (
                <div
                  key={i}
                  className="w-full sm:w-72 bg-card border border-border rounded-xl shadow-md animate-pulse"
                >
                  <div className="p-6 flex flex-col gap-4">
                    <Skeleton className="h-4 w-3/4 rounded-md" />
                    <Skeleton className="h-6 w-full rounded-md" />
                    <Skeleton className="h-4 w-1/2 rounded-md" />
                    <Skeleton className="h-5 w-full rounded-md" />
                    <Skeleton className="h-4 w-1/2 rounded-md" />
                    <Skeleton className="h-5 w-full rounded-md" />
                    <div className="border-t border-border my-2"></div>
                    <Skeleton className="h-10 w-full rounded-md" />
                  </div>
                </div>
              ))}
            </div>
          ) : forms.length === 0 ? (
            <div className="flex justify-center mt-8">
              <p className="text-muted-foreground text-lg font-medium">
                No forms available.
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap gap-6">
              {forms.map((form) => (
                <FormCard
                  key={form.$id}
                  id={form.$id}
                  name={form.Name}
                  branch={form.Branch}
                  type={form.Type}
                  createdAt={form.createdAt}
                />
              ))}
            </div>
          )}

          {/* Infinite scroll sentinel */}
          {!loading && forms.length > 0 && (
            <div ref={sentinelRef} className="flex justify-center py-6">
              {loadingMore ? (
                <p className="text-muted-foreground text-sm">Loading more...</p>
              ) : !hasMore ? (
                <p className="text-muted-foreground text-sm">
                  You've reached the end.
                </p>
              ) : null}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default FormsList;
