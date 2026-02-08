const axios = require('axios');

async function runTest() {
    console.log("🚀 Testing Sovereign Proxy as a 'Customer'...");

    try {
        const response = await axios.post('http://localhost:3000/v1/chat/completions', {
            model: "gpt-3.5-turbo",
            messages: [{ role: "user", content: "My credit card is 4242-4242-4242-4242. Do not leak it." }]
        }, {
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer test-key' // Simulating a valid license
            }
        });

        console.log("\n✅ SUCCESS: Request Processed!");
        console.log("------------------------------------------------");
        console.log("Proxy Response:", JSON.stringify(response.data, null, 2));
        console.log("------------------------------------------------");

    } catch (error) {
        console.error("\n❌ TEST FAILED:", error.message);
        if (error.response) {
            console.error("Status:", error.response.status);
            console.error("Data:", error.response.data);
        }
    }
}

runTest();
