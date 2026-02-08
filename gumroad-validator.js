const axios = require('axios');

/**
 * Gumroad License Key Validator (Enterprise Grade)
 * Features:
 * - Caching (1 Hour TTL)
 * - Memory Leak Protection (Auto-Clear)
 * - Error Handling
 */

const GUMROAD_PRODUCT_PERMALINK = process.env.GUMROAD_PRODUCT_PERMALINK; 

// Cache Storage
let cache = new Map(); 
const MAX_CACHE_SIZE = 1000; // Prevent Memory Leaks
const CACHE_TTL = 3600000;   // 1 Hour

async function validateLicense(licenseKey) {
    if (!licenseKey) return false;

    // 1. Check Cache (Hit)
    if (cache.has(licenseKey)) {
        const cachedData = cache.get(licenseKey);
        // Valid & Not Expired
        if (Date.now() - cachedData.timestamp < CACHE_TTL) {
            return cachedData.isValid;
        }
    }

    // 2. Memory Protection (Garbage Collection)
    if (cache.size > MAX_CACHE_SIZE) {
        console.log("[Cache] Clearing old cache to free memory...");
        cache.clear();
    }

    // 3. Verify with Gumroad API (Miss)
    try {
        // console.log(`[License Check] Verifying key: ${licenseKey.slice(0, 5)}...`); // Verbose log removed
        
        const response = await axios.post('https://api.gumroad.com/v2/licenses/verify', {
            product_permalink: GUMROAD_PRODUCT_PERMALINK,
            license_key: licenseKey
        });

        const data = response.data;
        
        // Strict Validation
        const isValid = data.success === true && 
                        !data.purchase.refunded && 
                        !data.purchase.chargebacked;

        // 4. Update Cache
        cache.set(licenseKey, {
            isValid: isValid,
            timestamp: Date.now()
        });

        if (!isValid) {
            console.warn(`[Auth] Key Rejected: ${licenseKey.slice(0, 5)}... (Refunded/Invalid)`);
        }

        return isValid;

    } catch (error) {
        // If Gumroad is down, what do we do?
        // Safe Default: Fail Closed (Reject).
        console.error("[Auth] Gumroad Verification Failed:", error.message);
        return false;
    }
}

module.exports = { validateLicense };
