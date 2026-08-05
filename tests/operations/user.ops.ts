export const GET_USER = `
  query GetUser($id: ID!) {
    user(id: $id) {
      id
      username
      email
      address {
        geo {
          lat
          lng
        }
      }
    }
  }
`;

export const GET_USER_POSTS = `
  query GetUserPosts($id: ID!, $options: PageQueryOptions) {
    user(id: $id) {
      id
      posts(options: $options) {
        data {
          id
          user {
            id
          }
        }
      }
    }
  }
`;

export interface GetUserResult {
    user: {
        id: string | null;
        username: string | null;
        email: string | null;
        address: { geo: { lat: number | null; lng: number | null } | null } | null;
    };
}

export interface GetUserPostsResult {
    user: {
        id: string | null;
        posts: { data: { id: string; user: { id: string } }[] };
    };
}
