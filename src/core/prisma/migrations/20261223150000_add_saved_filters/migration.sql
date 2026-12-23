-- CreateTable
CREATE TABLE "SavedFilter" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "query" TEXT NOT NULL DEFAULT '',
    "statuses" TEXT NOT NULL DEFAULT '',
    "priorities" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "_SavedFilterToTag" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL,
    CONSTRAINT "_SavedFilterToTag_A_fkey" FOREIGN KEY ("A") REFERENCES "SavedFilter" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_SavedFilterToTag_B_fkey" FOREIGN KEY ("B") REFERENCES "Tag" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "SavedFilter_name_key" ON "SavedFilter"("name");

-- CreateIndex
CREATE UNIQUE INDEX "SavedFilter_nameKey_key" ON "SavedFilter"("nameKey");

-- CreateIndex
CREATE UNIQUE INDEX "_SavedFilterToTag_AB_unique" ON "_SavedFilterToTag"("A", "B");

-- CreateIndex
CREATE INDEX "_SavedFilterToTag_B_index" ON "_SavedFilterToTag"("B");
