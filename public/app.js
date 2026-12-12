const LOCATIONS = ["Dow's Lake", "Fifth Avenue", "NAC"];

const COLORS = {
    "Dow's Lake": "#16803d",
    "Fifth Avenue": "#b7791f",
    "NAC": "#dc2626"
};

let iceChart;
let temperatureChart;
let refreshing = false;

function formatNumber(value) {
    return typeof value === "number"
        ? value.toFixed(1)
        : "N/A";
}

function getStatus(reading) {
    if (!reading) {
        return "Unknown";
    }

    const timestamp = Date.parse(reading.timestamp);
    const age = Date.now() - timestamp;

    // Treat readings older than 10 minutes as stale
    if (!Number.isFinite(timestamp) || age > 10 * 60 * 1000) {
        return "Unknown";
    }

    return ["Safe", "Caution", "Unsafe"].includes(
        reading.safetyStatus
    ) ? reading.safetyStatus : "Unknown";
}

function formatTime(timestamp) {
    return new Date(timestamp).toLocaleString("en-CA", {
        timeZone: "America/Toronto"
    });
}

function renderCards(readings) {
    const container = document.getElementById("sensor-cards");

    container.innerHTML = LOCATIONS.map(location => {
        const reading = readings.find(
            item => item.location === location
        );

        const status = getStatus(reading);
        const statusClass = status.toLowerCase();

        if (!reading) {
            return `
                <article class="sensor-card">
                    <h3>${location}</h3>
                    <span class="badge unknown">Unknown</span>
                    <p>Waiting for sensor data...</p>
                </article>
            `;
        }

        return `
            <article class="sensor-card ${statusClass}">
                <h3>${location}</h3>

                <span class="badge ${statusClass}">
                    ${status}
                </span>

                <div class="primary-reading">
                    <span>Average Ice Thickness</span>
                    <strong>
                        ${formatNumber(reading.avgIceThickness)} cm
                    </strong>
                </div>

                <div class="metric">
                    <span>Ice Min / Max</span>
                    <strong>
                        ${formatNumber(reading.minIceThickness)} /
                        ${formatNumber(reading.maxIceThickness)} cm
                    </strong>
                </div>

                <div class="metric">
                    <span>Surface Temperature</span>
                    <strong>
                        ${formatNumber(reading.avgSurfaceTemperature)} °C
                    </strong>
                </div>

                <div class="metric">
                    <span>Surface Min / Max</span>
                    <strong>
                        ${formatNumber(reading.minSurfaceTemperature)} /
                        ${formatNumber(reading.maxSurfaceTemperature)} °C
                    </strong>
                </div>

                <div class="metric">
                    <span>Maximum Snow</span>
                    <strong>
                        ${formatNumber(reading.maxSnowAccumulation)} cm
                    </strong>
                </div>

                <div class="metric">
                    <span>External Temperature</span>
                    <strong>
                        ${formatNumber(reading.avgExternalTemperature)} °C
                    </strong>
                </div>

                <div class="metric">
                    <span>Reading Count</span>
                    <strong>
                        ${Number(reading.readingCount) || 0}
                    </strong>
                </div>

                <p class="sensor-time">
                    Window ended: ${formatTime(reading.timestamp)}
                </p>
            </article>
        `;
    }).join("");
}

function updateOverallStatus(readings) {
    const statuses = LOCATIONS.map(location =>
        getStatus(
            readings.find(item => item.location === location)
        )
    );

    let overall = "Safe";

    if (statuses.includes("Unsafe")) {
        overall = "Unsafe";
    } else if (statuses.includes("Unknown")) {
        overall = "Unknown";
    } else if (statuses.includes("Caution")) {
        overall = "Caution";
    }

    const badge = document.getElementById("overall-status");

    badge.textContent = overall;
    badge.className = `badge ${overall.toLowerCase()}`;
}

function createChart(canvasId, unit) {
    return new Chart(document.getElementById(canvasId), {
        type: "line",
        data: {
            datasets: LOCATIONS.map(location => ({
                label: location,
                data: [],
                borderColor: COLORS[location],
                backgroundColor: COLORS[location],
                borderWidth: 2,
                tension: 0.25,
                pointRadius: 3
            }))
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            scales: {
                x: {
                    type: "linear",
                    ticks: {
                        maxTicksLimit: 7,
                        callback: value =>
                            new Date(value).toLocaleTimeString(
                                "en-CA",
                                {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                    timeZone: "America/Toronto"
                                }
                            )
                    }
                },
                y: {
                    title: {
                        display: true,
                        text: unit
                    }
                }
            },
            plugins: {
                tooltip: {
                    callbacks: {
                        title: items =>
                            formatTime(items[0].parsed.x)
                    }
                }
            }
        }
    });
}

function updateChart(chart, readings, field) {
    chart.data.datasets.forEach(dataset => {
        dataset.data = readings
            .filter(reading =>
                reading.location === dataset.label &&
                typeof reading[field] === "number"
            )
            .map(reading => ({
                x: Date.parse(reading.timestamp),
                y: reading[field]
            }))
            .filter(point => Number.isFinite(point.x))
            .sort((a, b) => a.x - b.x);
    });

    chart.options.scales.x.min =
        Date.now() - 60 * 60 * 1000;

    chart.options.scales.x.max = Date.now();

    chart.update();
}

async function refreshDashboard() {
    if (refreshing) {
        return;
    }

    refreshing = true;

    const errorMessage =
        document.getElementById("error-message");

    try {
        const [latestResponse, historyResponse] =
            await Promise.all([
                fetch("/api/latest", { cache: "no-store" }),
                fetch("/api/history", { cache: "no-store" })
            ]);

        if (!latestResponse.ok || !historyResponse.ok) {
            throw new Error("Unable to retrieve sensor data");
        }

        const latest = await latestResponse.json();
        const history = await historyResponse.json();

        renderCards(latest);
        updateOverallStatus(latest);

        updateChart(
            iceChart,
            history,
            "avgIceThickness"
        );

        updateChart(
            temperatureChart,
            history,
            "avgSurfaceTemperature"
        );

        document.getElementById("last-updated").textContent =
            `Last refreshed: ${formatTime(new Date())}`;

        errorMessage.textContent = "";

    } catch (error) {
        console.error(error);

        errorMessage.textContent =
            "Unable to refresh data. Check the backend connection.";

        updateOverallStatus([]);

    } finally {
        refreshing = false;
    }
}

iceChart = createChart("ice-chart", "cm");

temperatureChart = createChart(
    "temperature-chart",
    "°C"
);

renderCards([]);
refreshDashboard();

// Refresh the dashboard every 30 seconds
setInterval(refreshDashboard, 30000);