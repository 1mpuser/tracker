CREATE TABLE "BrowserReminder" (
    "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
    "date" DATE NOT NULL,
    "kind" TEXT NOT NULL,
    PRIMARY KEY ("userId", "date", "kind")
);
