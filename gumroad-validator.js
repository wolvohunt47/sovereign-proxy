const axios = require('axios');

/**
 * Gumroad License Key Validator
 * This module checks if the provided API Key is a valid, active Gumroad License Key.
 * 
 * Strategy:
 * 1. Customer buys "Sovereign Proxy" on Gumroad ($299/mo).
 * 2. Gumroad emails them a License Key.
 * 3. They put that key in their Authorization header: `Authorization: Bearer <LICENSE_KEY>`
 * 4. We verify it against Gumroad's API.
 */

const GUMROAD_PRODUCT_PERMALINK = process.env.GUMROAD_PRODUCT_PERMALINK; // e.g. 'sovereign-proxy-pro'

// Simple in-memory cache to avoid hitting Gumroad on every single request
// In production, use Redis.
const cache = new Map(); 

async function validateLicense(licenseKey) {
    // 1. Check Cache (Hit)
    if (cache.has(licenseKey)) {
        const cachedData = cache.get(licenseKey);
        // Cache is valid for 1 hour (3600000 ms)
        if (Date.now() - cachedData.timestamp < 3600000) {
            return cachedData.isValid;
        }
    }

    // 2. Verify with Gumroad API (Miss)
    try {
        console.log(`[License Check] Verifying key: ${licenseKey.slice(0, 5)}...`);
        
        const response = await axios.post('https://api.gumroad.com/v2/licenses/verify', {
            product_permalink: GUMROAD_PRODUCT_PERMALINK,
            license_key: licenseKey
        });

        const data = response.data;
        
        // Logic: Must be success=true AND not refunded/chargebacked
        const isValid = data.success === true && 
                        !data.purchase.refunded && 
                        !data.purchase.chargebacked;

        // 3. Update Cache
        cache.set(licenseKey, {
            isValid: isValid,
            timestamp: Date.now()
        });

        if (!isValid) {
            console.warn(`[License Check] Key ${licenseKey.slice(0, 5)}... is INVALID or REFUNDED.`);
        }

        return isValid;

    } catch (error) {
        console.error("[License Check] Error verifying with Gumroad:", error.response ? error.response.data : error.message);
        // Fail open or closed? For security, fail closed (false).
        return false;
    }
}

module.exports = { validateLicense };
