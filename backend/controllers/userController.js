import User from '../models/User.js';
import RolePermission from '../models/RolePermission.js';

export const getUsers = async (req, res) => {
  try {
    const users = await User.find({});
    res.json(users);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createUser = async (req, res) => {
  try {
    const user = new User(req.body);
    await user.save();
    res.status(201).json(user);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const updateUser = async (req, res) => {
  try {
    const { empId } = req.params;
    const user = await User.findOneAndUpdate({ empId }, req.body, { new: true });
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json(user);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const deleteUser = async (req, res) => {
  try {
    const { empId } = req.params;
    const user = await User.findOneAndDelete({ empId });
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ message: 'User deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Roles CRUD
export const getRoles = async (req, res) => {
  try {
    const roles = await RolePermission.find({});
    res.json(roles);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateRole = async (req, res) => {
  try {
    const { role } = req.params;
    const rolePermission = await RolePermission.findOneAndUpdate(
      { role },
      { permissions: req.body.permissions },
      { new: true, upsert: true }
    );
    res.json(rolePermission);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

