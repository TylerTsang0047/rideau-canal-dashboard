require("dotenv").config();

const express = require("express");
const path = require("path");
const { CosmosClient } = require("@azure/cosmos");

const app = express();
const PORT = process.env.PORT || 3000;

const LOCATIONS = ["Dow's Lake", "Fifth Avenue", "NAC"];

const client = new CosmosClient({
    endpoint: process.env.COSMOS_ENDPOINT,
    key: process.env.COSMOS_KEY
});

const container = client
    .database(process.env.COSMOS_DATABASE || "RideauCanalDB")
    .container(process.env.COSMOS_CONTAINER || "SensorAggregations");

app.use(express.static(path.join(__dirname, "public")));

// Retrieve the latest reading for each location
app.get("/api/latest", async (req, res) => {
    try {
        const readings = await Promise.all(
            LOCATIONS.map(async (location) => {
                const query = {
                    query: `
                        SELECT TOP 1 *
                        FROM c
                        WHERE c.location = @location
                        ORDER BY c.timestamp DESC
                    `,
                    parameters: [
                        { name: "@location", value: location }
                    ]
                };

                const { resources } = await container.items
                    .query(query, { partitionKey: location })
                    .fetchAll();

                return resources[0] || null;
            })
        );

        res.json(readings.filter(Boolean));

    } catch (error) {
        console.error("Latest readings error:", error.message);
        res.status(500).json({
            error: "Unable to retrieve latest readings"
        });
    }
});

// Retrieve historical readings from the last hour
app.get("/api/history", async (req, res) => {
    try {
        const cutoff = new Date(
            Date.now() - 60 * 60 * 1000
        ).toISOString();

        const query = {
            query: `
                SELECT *
                FROM c
                WHERE c.timestamp >= @cutoff
                ORDER BY c.timestamp ASC
            `,
            parameters: [
                { name: "@cutoff", value: cutoff }
            ]
        };

        const { resources } = await container.items
            .query(query)
            .fetchAll();

        res.json(resources);

    } catch (error) {
        console.error("History error:", error.message);
        res.status(500).json({
            error: "Unable to retrieve historical readings"
        });
    }
});

// Check whether the backend is running
app.get("/api/health", (req, res) => {
    res.json({
        status: "running",
        timestamp: new Date().toISOString()
    });
});

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Dashboard running on port ${PORT}`);
});