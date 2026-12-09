import express from 'express';
import { getUsers, createUser, updateUser, deleteUser, getRoles, updateRole } from '../../controllers/userController.js';

const router = express.Router();

// User Management
router.get('/users', getUsers);
router.post('/users', createUser);
router.patch('/users/:empId', updateUser);
router.delete('/users/:empId', deleteUser);

// Role Permissions
router.get('/roles', getRoles);
router.put('/roles/:role', updateRole);

export default router;
