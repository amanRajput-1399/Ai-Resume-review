const mongoose = require("mongoose")

let cached = global.__mongooseCache
if (!cached) {
    cached = global.__mongooseCache = { conn: null, promise: null }
}

async function connectToDB() {
    const uri = process.env.MONGO_URI
    if (!uri) {
        throw new Error("MONGO_URI is missing in environment variables")
    }

    if (cached.conn) {
        return cached.conn
    }

    if (!cached.promise) {
        cached.promise = mongoose
            .connect(uri, {
                serverSelectionTimeoutMS: 10000
            })
            .then((mongooseInstance) => {
                console.log("Connected to Database")
                return mongooseInstance
            })
            .catch((err) => {
                cached.promise = null
                console.error("MongoDB connection error:", err)
                throw err
            })
    }

    cached.conn = await cached.promise
    return cached.conn
}

module.exports = connectToDB