const { PrismaClient } = require('@prisma/client');
const { verifyPassword } = require('./src/lib/security/password');
const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany({
    where: {
      email: { in: ['vihsp@14gmail.com', 'vihsp14@gmail.com'] }
    },
    include: {
      accounts: true
    }
  });
  console.log('Users found:', users.length);
  for (const u of users) {
    console.log('User:', u.email, 'Role:', u.role, 'Status:', u.status);
    for (const acc of u.accounts) {
      console.log('  Account provider:', acc.provider, 'providerAccountId:', acc.providerAccountId);
      console.log('  Access token (hash):', acc.access_token ? acc.access_token.substring(0, 20) + '...' : null);
      if (acc.access_token) {
        const match = await verifyPassword('12369874#Vinicius', acc.access_token);
        console.log('  Password match with 12369874#Vinicius:', match);
      }
    }
  }
}

main().finally(() => prisma.$disconnect());
