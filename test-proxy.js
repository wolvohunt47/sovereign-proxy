const axios = require('axios');

async function testProxy() {
    console.log("🧪 Starting PII Redaction Test...");

    const piiPayload = {
        model: "gpt-3.5-turbo",
        messages: [
            {
                role: "user",
                content: "Hello, my email is himanshu@example.com and my credit card is 4111-1111-1111-1111. Please process this."
            }
        ]
    };

    try {
        const response = await axios.post('http://localhost:3000/v1/chat/completions', piiPayload);
        
        console.log("\n✅ Response Received:");
        console.log(JSON.stringify(response.data, null, 2));

        const responseContent = response.data.choices[0].message.content;
        
        if (responseContent.includes("himanshu@example.com")) {
            console.error("\n❌ FAILURE: Email was NOT redacted!");
        } else if (responseContent.includes("4111-1111-1111-1111")) {
            console.error("\n❌ FAILURE: Credit Card was NOT redacted!");
        } else {
            console.log("\n✨ SUCCESS: PII was successfully redacted before reaching the 'LLM'.");
        }

    } catch (error) {
        console.error("\n❌ Error connecting to proxy:", error.message);
        console.log("Make sure the server is running on port 3000!");
    }
}

testProxy();
