import mongoose from "mongoose";
import config from "./env.js";

const connectDB = async () => {
  try {
    const connect = await mongoose.connect(config.mongoUri);
    console.log(`MongoDB Connected: ${connect.connection.host} / ${connect.connection.name}`);
  } catch (error) {
    console.error(`MongoDB Connection Error: ${error.message}`);
    process.exit(1);
  }
};

export default connectDB;