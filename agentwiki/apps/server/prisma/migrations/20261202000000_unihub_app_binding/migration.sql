CREATE TABLE "UniHubAppBinding" (
    "namespace" TEXT NOT NULL,
    "localId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "centralId" TEXT NOT NULL,
    PRIMARY KEY ("namespace", "localId")
);
CREATE UNIQUE INDEX "UniHubAppBinding_namespace_centralId_key" ON "UniHubAppBinding"("namespace", "centralId");
