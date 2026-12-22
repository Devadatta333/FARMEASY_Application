import jwt from "jsonwebtoken";
import config from "../config/env.js";

const generateToken = (id, role) => {
  return jwt.sign({ id, role }, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  });
};

export default generateToken;
